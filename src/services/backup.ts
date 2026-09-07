import * as DocumentPicker from "expo-document-picker";
import { Directory, EncodingType, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { bytesToHex, bytesToUtf8, hexToBytes, randomBytes, utf8ToBytes } from "@noble/ciphers/utils.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { Share } from "react-native";
import { v4 as uuid } from "uuid";
import { Place } from "../types/place";
import { downloadPrivateGoogleDriveBackup, uploadPrivateGoogleDriveBackup } from "./googleDriveBackup";
import { sanitizeCountryCode } from "./location";
import { readDurableAppDataFromDatabaseSnapshot, replaceDurableAppDataInDatabase } from "./appDatabase";
import {
  exportPlaceDatabaseSnapshot,
  loadAllPlacesFromDatabase,
  PLACE_DATABASE_NAME,
  readPlacesFromDatabaseSnapshot,
} from "./placeDatabase";
import { formatPhoneNumberForDisplay, getPlacePhoneNumbers, normalizePhoneNumbers } from "./placePhones";
import { awaitPendingPlaceWrites } from "../store/placesStore";

const BACKUP_VERSION = 2;
const ENCRYPTED_BACKUP_VERSION = 1;
const SHARED_PLACES_VERSION = 1;
const ENCRYPTION_ITERATIONS = 1;
const LOCAL_BACKUP_KDF_NAME = "SHA256-DEVICE-KEY";
const LEGACY_BACKUP_KDF_NAME = "PBKDF2-HMAC-SHA256";
const BACKUP_KEY_MATERIAL = "localscout_backup_key_material";
const MAX_BACKUP_BYTES = 512 * 1024 * 1024;
const MAX_PHOTO_BYTES = 700 * 1024;
const MAX_COMPRESSED_PHOTO_BYTES = 220 * 1024;
const BACKUP_PHOTO_TIMEOUT_MS = 2500;
const BACKUP_PHOTO_PROCESS_TIMEOUT_MS = 7000;
const BACKUP_PHOTO_ATTEMPTS = [
  { maxDimension: 720, compress: 0.32 },
  { maxDimension: 560, compress: 0.24 },
  { maxDimension: 420, compress: 0.18 },
] as const;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SHARED_PLACES_MIME_TYPE = "application/json";
const LOCAL_BACKUP_DIR = "backups/";
const LOCAL_BACKUP_PREFIX = "localscout-backup-";
const LOCAL_BACKUP_EXTENSION = ".localscoutbackup";
const SHARED_PLACES_EXTENSION = ".localscoutshare";
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export type BackupTarget = "local" | "googleDrive";

export type BackupCreationOptions = {
  interactive?: boolean;
  retention?: number;
  /** Optional passphrase; when set, Google Drive payloads are encrypted with
   *  a PBKDF2-derived key instead of uploaded as plaintext JSON (LS-01). */
  passphrase?: string;
};

type BackupPhoto = {
  filename: string;
  mimeType: "image/jpeg";
  base64: string;
};

type BackupPlace = Omit<Place, "photos" | "menuPhotos"> & {
  photos: BackupPhoto[];
  menuPhotos?: BackupPhoto[];
};

type LocalScoutBackup = {
  app: "LocalScout";
  type?: "private-cloud-backup";
  version: number;
  exportedAt: string;
  places: BackupPlace[];
};

type LocalScoutDatabaseBackup = {
  app: "LocalScout";
  type: "database-backup";
  version: number;
  exportedAt: string;
  database: {
    name: typeof PLACE_DATABASE_NAME;
    format: "sqlite-serialized-base64";
    base64: string;
  };
  places?: BackupPlace[];
  skippedPhotos?: number;
};

type LocalScoutSharedPlaces = {
  app: "LocalScout";
  type: "shared-places";
  version: number;
  exportedAt: string;
  places: BackupPlace[];
};

type EncryptedBackupEnvelope = {
  app: "LocalScout";
  type: "encrypted-backup";
  version: number;
  createdAt: string;
  kdf: {
    name: typeof LOCAL_BACKUP_KDF_NAME | typeof LEGACY_BACKUP_KDF_NAME | typeof PASSPHRASE_BACKUP_KDF_NAME;
    iterations: number;
    salt: string;
  };
  cipher: {
    name: "XChaCha20-Poly1305";
    nonce: string;
  };
  payload: string;
};

let lastBackupSkippedPhotos = 0;

/** Number of photos the most recent backup could not include (audit LS-07).
 *  UI reads this after createEncryptedPlacesBackup to warn the user. */
export function getLastBackupSkippedPhotos() {
  return lastBackupSkippedPhotos;
}

export async function createEncryptedPlacesBackup(_places: Place[], target: BackupTarget, options: BackupCreationOptions = {}) {
  // Never write the caller's (possibly stale) in-memory snapshot back into
  // SQLite. Instead wait for the serialized write queue to settle, then read
  // a consistent snapshot from the database itself.
  await awaitPendingPlaceWrites();
  const backup = await createDatabaseBackupPayload();
  const retention = Math.max(1, options.retention ?? 4);

  if (target === "googleDrive") {
    if (options.passphrase) {
      // End-to-end encrypted cloud backup (audit LS-01): the Drive payload is
      // an AEAD envelope derived from the user's passphrase, not plaintext
      // JSON. Restore prompts for the same passphrase (LS-09 covers
      // cross-device recovery for local backups).
      const envelope = await encryptBackupPayload(backup, options.passphrase);
      const encryptedBackup = JSON.stringify(envelope, null, 2);
      assertBackupSize(encryptedBackup);
      await uploadPrivateGoogleDriveBackup(encryptedBackup, { interactive: options.interactive ?? true, retention });
      return "";
    }
    const rawBackup = JSON.stringify(backup, null, 2);
    assertBackupSize(rawBackup);
    await uploadPrivateGoogleDriveBackup(rawBackup, { interactive: options.interactive ?? true, retention });
    return "";
  }

  const envelope = await encryptBackupPayload(backup);
  const encryptedBackup = JSON.stringify(envelope, null, 2);
  assertBackupSize(encryptedBackup);
  return writeLocalBackupFile(encryptedBackup, retention);
}

async function createDatabaseBackupPayload(): Promise<LocalScoutDatabaseBackup> {
  // Read both representations from one settled state so the serialized
  // database and the portable places array cannot straddle a mutation.
  await awaitPendingPlaceWrites();
  const snapshot = await exportPlaceDatabaseSnapshot();
  const places = await loadAllPlacesFromDatabase();
  const skippedPhotos = { count: 0 };
  const backupPlaces = await Promise.all(places.map((place) => placeToBackupPlace(place, skippedPhotos)));
  lastBackupSkippedPhotos = skippedPhotos.count;
  return {
    app: "LocalScout",
    type: "database-backup",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    database: {
      name: PLACE_DATABASE_NAME,
      format: "sqlite-serialized-base64",
      base64: bytesToBase64(snapshot),
    },
    places: backupPlaces,
    skippedPhotos: skippedPhotos.count,
  };
}

export async function pickAndReadEncryptedPlacesBackup(source: BackupTarget) {
  if (source === "googleDrive") {
    const result = await downloadPrivateGoogleDriveBackup();
    if (result.canceled) {
      return { canceled: true as const, empty: result.empty, places: [] };
    }
    assertBackupSize(result.contents);
    const parsed = await parseBackup(result.contents);
    const places = await Promise.all(parsed.places.map((place) => backupPlaceToPlace(place)));
    return { canceled: false as const, places };
  }

  const raw = await readLatestLocalBackupFile();
  if (!raw) {
    return { canceled: true as const, empty: true as const, places: [] };
  }
  const parsed = await parseBackup(raw);
  const places = await Promise.all(parsed.places.map((place) => backupPlaceToPlace(place)));
  return { canceled: false as const, places };
}

export async function pickAndRestoreEncryptedPlacesBackup(source: BackupTarget, options: BackupCreationOptions = {}) {
  const raw = await readBackupSource(source);
  if (!raw.contents) {
    return { canceled: true as const, empty: raw.empty, places: [], restoredDatabase: false };
  }

  const payload = await parseBackupPayload(raw.contents, options.passphrase);
  if (isDatabaseBackupPayload(payload)) {
    const bytes = base64ToBytes(payload.database.base64);
    const durableData = await readDurableAppDataFromDatabaseSnapshot(bytes);
    if (!durableData.validSnapshot) {
      // Reject incompatible/corrupt snapshots before touching live state
      // (audit LS-02): previously a corrupt image was indistinguishable from
      // a valid empty one and silently wiped nothing or everything.
      throw new Error("Backup database snapshot is missing required tables.");
    }

    // Stage everything before committing (audit LS-03): decode places and
    // write their photo files only after the durable commit succeeds, so a
    // failure cannot leave a mixed-generation database behind.
    const parsed = await databaseBackupToLocalScoutBackup(payload);
    await replaceDurableAppDataInDatabase(durableData);
    const places = await Promise.all(parsed.places.map((place) => backupPlaceToPlace(place)));
    return { canceled: false as const, places, restoredDatabase: true };
  }

  const parsed = validateLocalScoutBackup(payload);
  const places = await Promise.all(parsed.places.map((place) => backupPlaceToPlace(place)));
  return { canceled: false as const, places, restoredDatabase: false };
}

export async function sharePlacesWithUsers(places: Place[]) {
  const placesToShare = await loadAllPlacesFromDatabase().catch(() => places);
  const sharedPlaces: LocalScoutSharedPlaces = {
    app: "LocalScout",
    type: "shared-places",
    version: SHARED_PLACES_VERSION,
    exportedAt: new Date().toISOString(),
    places: await Promise.all(placesToShare.map(placeToSharedPlace)),
  };
  const sharedFile = JSON.stringify(sharedPlaces, null, 2);
  assertBackupSize(sharedFile);
  const uri = await writeTextFile(`${LOCAL_BACKUP_PREFIX}shared-${safeTimestamp()}${SHARED_PLACES_EXTENSION}`, sharedFile);
  await shareFile(uri, SHARED_PLACES_MIME_TYPE, "Share Local Scout entries");
  return uri;
}

export async function pickAndReadSharedPlacesFile() {
  const raw = await pickTextDocument();
  if (!raw) {
    return { canceled: true as const, places: [] };
  }
  const shared = parseSharedPlaces(raw);
  const places = await Promise.all(
    shared.places.map((place) => backupPlaceToPlace(place, { regenerateId: true, clearPrivateFields: true }))
  );
  return { canceled: false as const, places };
}

export async function sharePlace(place: Place) {
  const message = buildPlaceShareText(place);
  const photo = place.photos[0];

  if (photo) {
    try {
      const result = await Share.share({ title: getPlaceTitle(place), message, url: photo });
      if (result.action !== Share.dismissedAction) {
        return true;
      }
    } catch {
      // Fall back to WhatsApp text below.
    }
  }

  return openWhatsAppText(message);
}

export function buildPlaceShareText(place: Place) {
  const title = getPlaceTitle(place);
  const query = `${place.location.latitude},${place.location.longitude}`;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${query}`;
  const keywords = [...place.categories, ...place.keywords].map(cleanText).filter(Boolean).join(", ");
  const phones = getPlacePhoneNumbers(place)
    .map((phone) => formatPhoneNumberForDisplay(phone, place.location.countryCode))
    .join(", ");
  return [title, keywords, phones, mapsUrl].filter(Boolean).join("\n").slice(0, 1200);
}

async function placeToBackupPlace(place: Place, skippedPhotos?: { count: number }): Promise<BackupPlace> {
  const photos: BackupPhoto[] = [];
  const menuPhotos: BackupPhoto[] = [];

  for (const uri of place.photos.slice(0, 5)) {
    const backupPhoto = await uriToBackupPhoto(uri);
    if (backupPhoto) {
      photos.push(backupPhoto);
    } else if (skippedPhotos) {
      skippedPhotos.count += 1;
    }
  }

  for (const uri of (place.menuPhotos ?? []).slice(0, 5)) {
    const backupPhoto = await uriToBackupPhoto(uri);
    if (backupPhoto) {
      menuPhotos.push(backupPhoto);
    } else if (skippedPhotos) {
      skippedPhotos.count += 1;
    }
  }

  return {
    ...place,
    name: cleanOptionalText(place.name, 90),
    location: sanitizePlaceLocation(place.location),
    keywords: place.keywords.map(cleanText).filter(Boolean).slice(0, 20),
    categories: place.categories.map(cleanText).filter(Boolean).slice(0, 20),
    phoneNumber: getPlacePhoneNumbers(place)[0],
    phoneNumbers: getPlacePhoneNumbers(place),
    personalNote: cleanOptionalText(place.personalNote, 1200),
    publicNote: cleanOptionalText(place.publicNote, 1200),
    photos,
    menuPhotos,
  };
}

async function placeToSharedPlace(place: Place): Promise<BackupPlace> {
  const backupPlace = await placeToBackupPlace(place);
  return {
    ...backupPlace,
    personalRating: 0,
    ratingQuality: undefined,
    ratingPrice: undefined,
    personalNote: undefined,
    publicNote: cleanOptionalText(backupPlace.publicNote, 1200),
  };
}

async function uriToBackupPhoto(uri: string): Promise<BackupPhoto | undefined> {
  const file = new File(uri);
  if (!file.exists) {
    return undefined;
  }

  const base64 = await compressPhotoForBackup(uri);
  if (!base64) {
    return undefined;
  }
  return {
    filename: `${uuid()}.jpg`,
    mimeType: "image/jpeg",
    base64,
  };
}

async function compressPhotoForBackup(uri: string) {
  const dimensions = await withTimeout(getImageDimensions(uri), BACKUP_PHOTO_PROCESS_TIMEOUT_MS);
  if (!dimensions) {
    return readSmallOriginalPhoto(uri);
  }

  for (const attempt of BACKUP_PHOTO_ATTEMPTS) {
    const result = await withTimeout(renderCompressedPhoto(uri, dimensions, attempt), BACKUP_PHOTO_PROCESS_TIMEOUT_MS);
    if (result?.base64 && isSafeBase64(result.base64, MAX_COMPRESSED_PHOTO_BYTES)) {
      return result.base64;
    }
  }

  return readSmallOriginalPhoto(uri);
}

async function getImageDimensions(uri: string) {
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  return { width: image.width, height: image.height };
}

async function renderCompressedPhoto(
  uri: string,
  dimensions: { width: number; height: number },
  attempt: (typeof BACKUP_PHOTO_ATTEMPTS)[number]
) {
  const context = ImageManipulator.manipulate(uri);
  const longestSide = Math.max(dimensions.width, dimensions.height);

  if (longestSide > attempt.maxDimension) {
    if (dimensions.width >= dimensions.height) {
      context.resize({ width: attempt.maxDimension });
    } else {
      context.resize({ height: attempt.maxDimension });
    }
  }

  const image = await context.renderAsync();
  return image.saveAsync({
    base64: true,
    compress: attempt.compress,
    format: SaveFormat.JPEG,
  });
}

async function readSmallOriginalPhoto(uri: string) {
  const file = new File(uri);
  if (!file.exists || !file.size || file.size > MAX_COMPRESSED_PHOTO_BYTES) {
    return undefined;
  }
  const base64 = await withTimeout(file.base64(), BACKUP_PHOTO_TIMEOUT_MS);
  return base64 && isSafeBase64(base64, MAX_COMPRESSED_PHOTO_BYTES) ? base64 : undefined;
}

async function backupPlaceToPlace(
  place: BackupPlace,
  options: { regenerateId?: boolean; clearPrivateFields?: boolean } = {}
): Promise<Place> {
  const photos: string[] = [];
  const menuPhotos: string[] = [];
  const rawPhotos = Array.isArray(place.photos) ? place.photos : [];
  const rawMenuPhotos = Array.isArray(place.menuPhotos) ? place.menuPhotos : [];
  const rawLocation: Record<string, unknown> = isRecord(place.location) ? place.location : {};
  const now = new Date().toISOString();

  for (const photo of rawPhotos.slice(0, 5)) {
    const uri = await writeImportedPhoto(photo);
    if (uri) {
      photos.push(uri);
    }
  }

  for (const photo of rawMenuPhotos.slice(0, 5)) {
    const uri = await writeImportedPhoto(photo);
    if (uri) {
      menuPhotos.push(uri);
    }
  }

  return {
    id: options.regenerateId ? uuid() : (cleanOptionalText(place.id, 80) ?? uuid()),
    name: cleanOptionalText(place.name, 90),
    photos,
    menuPhotos,
    location: {
      latitude: clampNumber(rawLocation.latitude, -90, 90, 30.0444),
      longitude: clampNumber(rawLocation.longitude, -180, 180, 31.2357),
      address: cleanOptionalText(rawLocation.address, 240),
      countryCode: sanitizeCountryCode(rawLocation.countryCode),
    },
    keywords: cleanStringArray(place.keywords, 20, 60),
    categories: cleanStringArray(place.categories, 20, 60),
    phoneNumber: normalizePhoneNumbers([...(Array.isArray(place.phoneNumbers) ? place.phoneNumbers : []), place.phoneNumber])[0],
    phoneNumbers: normalizePhoneNumbers([...(Array.isArray(place.phoneNumbers) ? place.phoneNumbers : []), place.phoneNumber]).slice(0, 8),
    workingHours: sanitizeWorkingHours(place.workingHours),
    personalRating: options.clearPrivateFields ? 0 : clampNumber(place.personalRating ?? 0, 0, 5, 0),
    ratingQuality: options.clearPrivateFields ? undefined : clampNumber(place.ratingQuality ?? place.personalRating ?? 0, 0, 5, 0),
    ratingPrice: options.clearPrivateFields ? undefined : clampNumber(place.ratingPrice ?? place.personalRating ?? 0, 0, 5, 0),
    personalNote: options.clearPrivateFields ? undefined : cleanOptionalText(place.personalNote, 1200),
    publicNote: cleanOptionalText(place.publicNote, 1200),
    createdAt: options.regenerateId ? now : sanitizeIsoDate(place.createdAt),
    updatedAt: options.regenerateId ? now : sanitizeIsoDate(place.updatedAt),
  };
}

async function writeImportedPhoto(photo: unknown) {
  if (!isRecord(photo) || photo.mimeType !== "image/jpeg" || !isSafeBase64(photo.base64, MAX_PHOTO_BYTES)) {
    return undefined;
  }
  const base64 = String(photo.base64);
  const directory = new Directory(Paths.document, "places");
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  const file = new File(directory, `${uuid()}.jpg`);
  file.write(base64, { encoding: EncodingType.Base64 });
  return file.uri;
}

async function writeTextFile(filename: string, text: string) {
  const file = new File(Paths.cache, filename);
  file.write(text, { encoding: EncodingType.UTF8 });
  return file.uri;
}

async function writeLocalBackupFile(text: string, retention: number) {
  const directory = await ensureLocalBackupDirectory();
  const file = new File(directory, `${LOCAL_BACKUP_PREFIX}${safeTimestamp()}${LOCAL_BACKUP_EXTENSION}`);
  file.write(text, { encoding: EncodingType.UTF8 });
  pruneLocalBackupFiles(directory, retention);
  return file.uri;
}

function pruneLocalBackupFiles(directory: Directory, retention: number) {
  const files = readDirectoryFiles(directory)
    .filter((name) => name.startsWith(LOCAL_BACKUP_PREFIX) && name.endsWith(LOCAL_BACKUP_EXTENSION))
    .sort()
    .reverse();
  for (const name of files.slice(retention)) {
    try {
      new File(directory, name).delete();
    } catch {
      // Retention cleanup must never fail a successful backup.
    }
  }
}

async function readLatestLocalBackupFile() {
  const directory = await ensureLocalBackupDirectory();
  const files = readDirectoryFiles(directory);
  const latest = files
    .filter((file) => file.startsWith(LOCAL_BACKUP_PREFIX) && file.endsWith(LOCAL_BACKUP_EXTENSION))
    .sort()
    .reverse()[0];
  if (!latest) {
    return undefined;
  }
  const raw = await new File(directory, latest).text();
  if (raw.length > MAX_BACKUP_BYTES) {
    throw new Error("BACKUP_IMPORT_TOO_LARGE");
  }
  return raw;
}

async function ensureLocalBackupDirectory() {
  const directory = new Directory(Paths.document, LOCAL_BACKUP_DIR);
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  return directory;
}

async function pickTextDocument() {
  const result = await DocumentPicker.getDocumentAsync({
    type: "*/*",
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled) {
    return undefined;
  }

  const asset = result.assets[0];
  if (!asset?.uri) {
    throw new Error("BACKUP_IMPORT_EMPTY");
  }
  if (asset.size && asset.size > MAX_BACKUP_BYTES) {
    throw new Error("BACKUP_IMPORT_TOO_LARGE");
  }

  const raw = await new File(asset.uri).text();
  if (raw.length > MAX_BACKUP_BYTES) {
    throw new Error("BACKUP_IMPORT_TOO_LARGE");
  }
  return raw;
}

function readDirectoryFiles(directory: Directory) {
  try {
    return directory
      .list()
      .filter((entry): entry is File => entry instanceof File)
      .map((file) => file.name);
  } catch {
    return [];
  }
}

async function shareFile(uri: string, mimeType: string, dialogTitle: string) {
  if (!(await Sharing.isAvailableAsync())) {
    return;
  }
  await Sharing.shareAsync(uri, { mimeType, dialogTitle });
}

const PASSPHRASE_BACKUP_KDF_NAME = "PBKDF2-HMAC-SHA256-PASSPHRASE";
const PASSPHRASE_KDF_ITERATIONS = 210_000;

async function encryptBackupPayload(
  backup: LocalScoutBackup | LocalScoutDatabaseBackup,
  passphrase?: string
): Promise<EncryptedBackupEnvelope> {
  const salt = randomBytes(16);
  const nonce = randomBytes(24);
  const usePassphrase = Boolean(passphrase && passphrase.length > 0);
  // Passphrase-encrypted backups derive their key from the user secret so
  // they can be restored on any device (audit LS-01/LS-09). Device-key
  // backups remain the default only for local same-device files.
  const kdfName = usePassphrase ? PASSPHRASE_BACKUP_KDF_NAME : LOCAL_BACKUP_KDF_NAME;
  const iterations = usePassphrase ? PASSPHRASE_KDF_ITERATIONS : ENCRYPTION_ITERATIONS;
  const keyMaterial = usePassphrase ? passphrase! : await getBackupKeyMaterial();
  const key = await deriveBackupKey(keyMaterial, salt, kdfName, iterations);
  const payload = xchacha20poly1305(key, nonce).encrypt(utf8ToBytes(JSON.stringify(backup)));

  return {
    app: "LocalScout",
    type: "encrypted-backup",
    version: ENCRYPTED_BACKUP_VERSION,
    createdAt: backup.exportedAt,
    kdf: {
      name: kdfName,
      iterations,
      salt: bytesToHex(salt),
    },
    cipher: {
      name: "XChaCha20-Poly1305",
      nonce: bytesToHex(nonce),
    },
    payload: bytesToHex(payload),
  };
}

async function decryptBackupPayload(envelope: EncryptedBackupEnvelope, passphrase?: string): Promise<unknown> {
  if (
    envelope.version !== ENCRYPTED_BACKUP_VERSION ||
    (envelope.kdf?.name !== LOCAL_BACKUP_KDF_NAME &&
      envelope.kdf?.name !== LEGACY_BACKUP_KDF_NAME &&
      envelope.kdf?.name !== PASSPHRASE_BACKUP_KDF_NAME) ||
    envelope.cipher?.name !== "XChaCha20-Poly1305"
  ) {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }

  const salt = safeHexToBytes(envelope.kdf.salt, 16, "BACKUP_IMPORT_UNSUPPORTED");
  const nonce = safeHexToBytes(envelope.cipher.nonce, 24, "BACKUP_IMPORT_UNSUPPORTED");
  const payload = safeHexToBytes(envelope.payload, undefined, "BACKUP_IMPORT_UNSUPPORTED");
  const iterations = clampNumber(envelope.kdf.iterations, 50_000, 600_000, ENCRYPTION_ITERATIONS);
  const keyMaterial = envelope.kdf.name === PASSPHRASE_BACKUP_KDF_NAME ? passphrase ?? "" : await getBackupKeyMaterial();
  const key = await deriveBackupKey(keyMaterial, salt, envelope.kdf.name, iterations);

  try {
    const decrypted = xchacha20poly1305(key, nonce).decrypt(payload);
    return JSON.parse(bytesToUtf8(decrypted));
  } catch {
    throw new Error("BACKUP_IMPORT_DECRYPT_FAILED");
  }
}

async function getBackupKeyMaterial() {
  const existing = await SecureStore.getItemAsync(BACKUP_KEY_MATERIAL, SECURE_OPTIONS);
  if (existing) {
    return existing;
  }

  const created = bytesToHex(randomBytes(32));
  await SecureStore.setItemAsync(BACKUP_KEY_MATERIAL, created, SECURE_OPTIONS);
  return created;
}

async function deriveBackupKey(keyMaterial: string, salt: Uint8Array, kdfName: string, iterations: number) {
  if (kdfName === LOCAL_BACKUP_KDF_NAME) {
    const material = utf8ToBytes(`${keyMaterial}:${bytesToHex(salt)}`);
    return sha256(material);
  }
  return pbkdf2Async(sha256, keyMaterial, salt, { c: iterations, dkLen: 32 });
}

function safeHexToBytes(value: unknown, expectedBytes: number | undefined, error: string) {
  if (typeof value !== "string" || !/^[a-f0-9]*$/i.test(value)) {
    throw new Error(error);
  }
  const bytes = hexToBytes(value);
  if (expectedBytes !== undefined && bytes.length !== expectedBytes) {
    throw new Error(error);
  }
  return bytes;
}

async function readBackupSource(source: BackupTarget) {
  if (source === "googleDrive") {
    const result = await downloadPrivateGoogleDriveBackup();
    if (result.canceled) {
      return { empty: result.empty, contents: "" };
    }
    assertBackupSize(result.contents);
    return { empty: false, contents: result.contents };
  }

  const raw = await readLatestLocalBackupFile();
  return { empty: !raw, contents: raw ?? "" };
}

async function parseBackupPayload(raw: string, passphrase?: string): Promise<LocalScoutBackup | LocalScoutDatabaseBackup> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("BACKUP_IMPORT_INVALID_JSON");
  }

  if (!isRecord(parsed) || parsed.app !== "LocalScout") {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }
  if (parsed.type === "private-cloud-backup" || parsed.type === undefined) {
    return validateLocalScoutBackup(parsed);
  }
  if (parsed.type === "database-backup") {
    return validateDatabaseBackup(parsed);
  }
  if (parsed.type !== "encrypted-backup") {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }

  const decrypted = await decryptBackupPayload(parsed as EncryptedBackupEnvelope, passphrase);
  if (isRecord(decrypted) && decrypted.type === "database-backup") {
    return validateDatabaseBackup(decrypted);
  }
  return validateLocalScoutBackup(decrypted);
}

async function parseBackup(raw: string): Promise<LocalScoutBackup> {
  const payload = await parseBackupPayload(raw);
  return isDatabaseBackupPayload(payload) ? databaseBackupToLocalScoutBackup(payload) : validateLocalScoutBackup(payload);
}

function parseSharedPlaces(raw: string): LocalScoutSharedPlaces {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("BACKUP_IMPORT_INVALID_JSON");
  }

  if (
    !isRecord(parsed) ||
    parsed.app !== "LocalScout" ||
    parsed.type !== "shared-places" ||
    parsed.version !== SHARED_PLACES_VERSION ||
    !Array.isArray(parsed.places)
  ) {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }
  return parsed as LocalScoutSharedPlaces;
}

async function databaseBackupToLocalScoutBackup(value: unknown): Promise<LocalScoutBackup> {
  const backup = validateDatabaseBackup(value);
  if (Array.isArray(backup.places)) {
    return validateLocalScoutBackup({
      app: "LocalScout",
      version: BACKUP_VERSION,
      exportedAt: backup.exportedAt,
      places: backup.places,
    });
  }
  const places = await readPlacesFromDatabaseSnapshot(base64ToBytes(backup.database.base64));
  return {
    app: "LocalScout",
    version: BACKUP_VERSION,
    exportedAt: backup.exportedAt,
    places: await Promise.all(places.map((place) => placeToBackupPlace(place))),
  };
}

function validateDatabaseBackup(value: unknown): LocalScoutDatabaseBackup {
  if (
    !isRecord(value) ||
    value.app !== "LocalScout" ||
    value.type !== "database-backup" ||
    value.version !== BACKUP_VERSION ||
    !isRecord(value.database) ||
    value.database.name !== PLACE_DATABASE_NAME ||
    value.database.format !== "sqlite-serialized-base64" ||
    typeof value.database.base64 !== "string"
  ) {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }
  return {
    app: "LocalScout",
    type: "database-backup",
    version: BACKUP_VERSION,
    exportedAt: typeof value.exportedAt === "string" ? value.exportedAt : new Date().toISOString(),
    database: {
      name: PLACE_DATABASE_NAME,
      format: "sqlite-serialized-base64",
      base64: value.database.base64,
    },
    places: Array.isArray(value.places) ? (value.places as BackupPlace[]) : undefined,
  };
}

function isDatabaseBackupPayload(value: LocalScoutBackup | LocalScoutDatabaseBackup): value is LocalScoutDatabaseBackup {
  return value.type === "database-backup";
}

function validateLocalScoutBackup(value: unknown): LocalScoutBackup {
  if (!isRecord(value) || value.app !== "LocalScout" || value.version !== BACKUP_VERSION || !Array.isArray(value.places)) {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }
  return value as LocalScoutBackup;
}

function assertBackupSize(raw: string) {
  if (raw.length > MAX_BACKUP_BYTES) {
    throw new Error("BACKUP_TOO_LARGE");
  }
}

function bytesToBase64(bytes: Uint8Array) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    output += alphabet[first >> 2];
    output += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
    output += index + 1 < bytes.length ? alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)] : "=";
    output += index + 2 < bytes.length ? alphabet[(third ?? 0) & 63] : "=";
  }
  return output;
}

function base64ToBytes(value: string) {
  const clean = value.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }
  const lookup = new Map("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".split("").map((char, index) => [char, index]));
  const bytes: number[] = [];
  for (let index = 0; index < clean.length; index += 4) {
    const a = lookup.get(clean[index]);
    const b = lookup.get(clean[index + 1]);
    const c = clean[index + 2] === "=" ? undefined : lookup.get(clean[index + 2]);
    const d = clean[index + 3] === "=" ? undefined : lookup.get(clean[index + 3]);
    if (
      a === undefined ||
      b === undefined ||
      (clean[index + 2] !== "=" && c === undefined) ||
      (clean[index + 3] !== "=" && d === undefined)
    ) {
      throw new Error("BACKUP_IMPORT_UNSUPPORTED");
    }
    bytes.push((a << 2) | (b >> 4));
    if (c !== undefined) {
      bytes.push(((b & 15) << 4) | (c >> 2));
    }
    if (c !== undefined && d !== undefined) {
      bytes.push(((c & 3) << 6) | d);
    }
  }
  return new Uint8Array(bytes);
}

function sanitizePlaceLocation(location: Place["location"]) {
  return {
    latitude: clampNumber(location.latitude, -90, 90, 30.0444),
    longitude: clampNumber(location.longitude, -180, 180, 31.2357),
    address: cleanOptionalText(location.address, 240),
    countryCode: sanitizeCountryCode(location.countryCode),
  };
}

function sanitizeWorkingHours(workingHours: Place["workingHours"]) {
  if (!workingHours) {
    return undefined;
  }
  const open = typeof workingHours.open === "string" && TIME_RE.test(workingHours.open) ? workingHours.open : undefined;
  const close = typeof workingHours.close === "string" && TIME_RE.test(workingHours.close) ? workingHours.close : undefined;
  return open || close ? { open, close } : undefined;
}

function cleanStringArray(value: unknown, maxItems: number, maxLength: number) {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(new Set(value.map((item) => cleanText(String(item)).slice(0, maxLength)).filter(Boolean))).slice(0, maxItems);
}

function cleanOptionalText(value: unknown, maxLength: number) {
  const clean = typeof value === "string" ? cleanText(value).slice(0, maxLength) : "";
  return clean || undefined;
}

function cleanText(value: string) {
  return value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
}

function getPlaceTitle(place: Place) {
  return cleanText(place.name || place.keywords[0] || place.categories[0] || "Local Scout place");
}

function clampNumber(value: unknown, min: number, max: number, fallback: number) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, number));
}

function sanitizeIsoDate(value: unknown) {
  const date = typeof value === "string" ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function safeTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function isSafeBase64(value: unknown, maxBytes: number) {
  if (typeof value !== "string" || !/^[a-z0-9+/=\r\n]+$/i.test(value)) {
    return false;
  }
  return Math.ceil(value.replace(/\s/g, "").length * 0.75) <= maxBytes;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), timeoutMs);
    promise
      .then((value) => resolve(value))
      .catch(() => resolve(undefined))
      .finally(() => clearTimeout(timer));
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function openWhatsAppText(text: string) {
  const { openWhatsAppText: openText } = await import("./linking");
  return openText(text);
}
