import { runDataMaintenance } from "./dataMaintenance";
import { withPhotoImport } from "./photos";
import {
  MAX_BACKUP_BYTES,
  MAX_BACKUP_PAYLOAD_BYTES,
  MAX_DATABASE_BACKUP_BYTES,
  MAX_AGGREGATE_PHOTO_BYTES,
  reservePhotoBytes,
  assertTextBudget,
} from "./backupLimits";
import * as DocumentPicker from "expo-document-picker";
import { Directory, EncodingType, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as SecureStore from "expo-secure-store";
import * as Sharing from "expo-sharing";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { bytesToHex, bytesToUtf8, hexToBytes, randomBytes, utf8ToBytes } from "@noble/ciphers/utils.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { Platform, Share } from "react-native";
import { v4 as uuid } from "uuid";
import { Place } from "../types/place";
import {
  downloadPrivateGoogleDriveBackup,
  downloadPrivateGoogleDriveRecoveryKey,
  getOrCreatePrivateGoogleDriveRecoveryKey,
  uploadPrivateGoogleDriveBackup,
} from "./googleDriveBackup";
import { BACKUP_EXTENSION, BACKUP_FILE_PREFIX, BACKUP_RETENTION, BackupKind, backupsToPrune, isBackupFileName, makeBackupFileName } from "./backupFilePolicy";
import {
  ensureLocalBackupFolder, withLocalBackupStorage,
  getOrCreateLocalFolderRecoveryKey, readLocalFolderRecoveryKey, listLocalFolderFiles,
  writeLocalFolderFile, readLatestLocalFolderBackup, requestLocalBackupRestoreAccess, pruneLocalFolderBackups, LocalFolderRecoveryKey,
} from "./localBackupStorage";
import { sanitizeCountryCode } from "./location";
import { storage } from "./storage";

import {
  exportPlaceDatabaseSnapshot,
  replaceAllPlacesInDatabase,
  upsertPlacesInDatabase,
  cleanupUnreferencedPlacePhotos,
  loadAllPlacesFromDatabase,
  PLACE_DATABASE_NAME,
  readPlacesFromDatabaseSnapshot,
} from "./placeDatabase";
import { readDurableAppDataFromDatabaseSnapshot, restorePlacesTransaction } from "./appDatabase";
import { formatPhoneNumberForDisplay, getPlacePhoneNumbers, normalizePhoneNumbers } from "./placePhones";
import { awaitPendingPlaceWrites } from "../store/placesStore";

const BACKUP_VERSION = 2;
const ENCRYPTED_BACKUP_VERSION = 1;
const SHARED_PLACES_VERSION = 1;
const ENCRYPTION_ITERATIONS = 1;
const LOCAL_BACKUP_KDF_NAME = "SHA256-DEVICE-KEY";
const LOCAL_FOLDER_BACKUP_KDF_NAME = "SHA256-LOCAL-FOLDER-KEY";
const DRIVE_BACKUP_KDF_NAME = "SHA256-GOOGLE-DRIVE-KEY";
const LEGACY_BACKUP_KDF_NAME = "PBKDF2-HMAC-SHA256";
const BACKUP_KEY_MATERIAL = "localscout_backup_key_material";
const MAX_PHOTO_BYTES = 700 * 1024;
// CR-08: aggregate decoded-photo budget for imports — many small photos
// must not cumulatively exhaust memory even when each passes its cap.
// Photo conversion (native image decode + file writes) runs with bounded
// concurrency instead of Promise.all over every place at once.
const PHOTO_CONCURRENCY = 4;

async function mapWithBoundedConcurrency<TIn, TOut>(items: TIn[], limit: number, worker: (item: TIn) => Promise<TOut>): Promise<TOut[]> {
  const results: TOut[] = new Array(items.length);
  let nextIndex = 0;
  let failed = false;
  let failure: unknown;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const index = nextIndex++;
      if (failed || index >= items.length) {
        return;
      }
      try {
        results[index] = await worker(items[index]);
      } catch (error) {
        if (!failed) failure = error;
        failed = true;
      }
    }
  });
  await Promise.all(runners);
  if (failed) throw failure;
  return results;
}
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
const SHARED_PLACES_EXTENSION = ".localscoutshare";
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export type BackupTarget = "local" | "googleDrive";

export type BackupCreationOptions = {
  interactive?: boolean;
  retention?: 1;
  kind?: BackupKind;
  /** Optional recovery passphrase. Otherwise Android local backups use the chosen folder's recovery key and Drive backups use the same Google account. */
  passphrase?: string;
};

export type BackupCreationResult = { uri: string; cleanupWarning: boolean };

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
    name: typeof LOCAL_BACKUP_KDF_NAME | typeof LOCAL_FOLDER_BACKUP_KDF_NAME | typeof DRIVE_BACKUP_KDF_NAME | typeof LEGACY_BACKUP_KDF_NAME | typeof PASSPHRASE_BACKUP_KDF_NAME;
    iterations: number;
    salt: string;
    keyFileId?: string;
  };
  cipher: {
    name: "XChaCha20-Poly1305";
    nonce: string;
  };
  payload: string;
};

let lastBackupSkippedPhotos = 0;
let lastBackupWasEntriesOnly = false;

/** Number of photos the most recent backup could not include (audit LS-07).
 *  UI reads this after createEncryptedPlacesBackup to warn the user. */
export function getLastBackupSkippedPhotos() {
  return lastBackupSkippedPhotos;
}

/** True when the most recent backup carried the entries but not the raw
 *  database snapshot, because this device's SQLite handle refused to
 *  serialize it. The UI tells the user so the difference is not silent. */
export function getLastBackupWasEntriesOnly() {
  return lastBackupWasEntriesOnly;
}

/**
 * Backup payload used when the raw SQLite snapshot cannot be read on this
 * device. It is the same portable shape the importer has always accepted
 * (\`private-cloud-backup\`), so a restore still brings every entry back.
 */
async function createPortableEntriesPayload(): Promise<LocalScoutBackup> {
  const places = await loadAllPlacesFromDatabase();
  const skippedPhotos = { count: 0 };
  const budget = { bytes: 0 };
  const backupPlaces = await mapWithBoundedConcurrency(places, PHOTO_CONCURRENCY, (place) =>
    placeToBackupPlace(place, skippedPhotos, budget)
  );
  lastBackupSkippedPhotos = skippedPhotos.count;
  lastBackupWasEntriesOnly = true;
  return {
    app: "LocalScout",
    type: "private-cloud-backup",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    places: backupPlaces,
  };
}

export async function createEncryptedPlacesBackup(
  _places: Place[],
  target: BackupTarget,
  options: BackupCreationOptions = {}
): Promise<BackupCreationResult> {
  assertBackupPassphraseStrength(options.passphrase);
  // Never write the caller's (possibly stale) in-memory snapshot back into
  // SQLite. Instead wait for the serialized write queue to settle, then read
  // a consistent snapshot from the database itself.
  await awaitPendingPlaceWrites();
  // Some Android devices cannot serialize the live SQLite handle (SQLite
  // CANTOPEN) even though every normal query works. Losing the raw snapshot
  // costs the shopping lists; losing the whole backup costs the user
  // everything, so fall back to the portable entries payload, which still
  // restores every place, photo, category and note.
  const backup = await createDatabaseBackupPayload().catch((error) => {
    console.error("[backup] database snapshot unavailable, saving entries only:", error);
    return createPortableEntriesPayload();
  });
  const kind = options.kind ?? "manual";
  const retention = BACKUP_RETENTION;

  if (target === "local" && Platform.OS === "android") {
    return withLocalBackupStorage(async () => {
      const folder = await ensureLocalBackupFolder(options.interactive ?? true);
      const folderKey = await getOrCreateLocalFolderRecoveryKey(folder);
      await migrateLegacyLocalBackups(folder, folderKey);
      const encryptedBackup = JSON.stringify(await encryptBackupPayload(backup, options.passphrase, undefined, folderKey));
      assertBackupSize(encryptedBackup);
      const uri = await writeLocalFolderFile(folder, makeBackupFileName(safeTimestamp(), kind), encryptedBackup);
      const cleanupWarning = await pruneLocalFolderBackups(folder, kind, retention).catch(() => true);
      return { uri, cleanupWarning };
    });
  }
  // Drive keeps its recovery key in the same private Drive app folder.
  const driveKey =
    target === "googleDrive" && !options.passphrase
      ? await getOrCreatePrivateGoogleDriveRecoveryKey(options.interactive ?? true)
      : undefined;
  const envelope = await encryptBackupPayload(backup, options.passphrase, driveKey);
  const encryptedBackup = JSON.stringify(envelope);
  assertBackupSize(encryptedBackup);
  if (target === "googleDrive") {
    const result = await uploadPrivateGoogleDriveBackup(encryptedBackup, { interactive: options.interactive ?? true, retention, kind });
    return { uri: "", cleanupWarning: result.cleanupWarning };
  }
  return { uri: await writeLocalBackupFile(encryptedBackup, retention, kind), cleanupWarning: false };
}

async function createDatabaseBackupPayload(): Promise<LocalScoutDatabaseBackup> {
  // Read both representations from one settled state so the serialized
  // database and the portable places array cannot straddle a mutation.
  await awaitPendingPlaceWrites();
  const snapshot = await exportPlaceDatabaseSnapshot(MAX_DATABASE_BACKUP_BYTES);
  // CR-07: derive the portable places array from the SAME serialized bytes
  // that go into the backup. A second live read could observe a different
  // database generation if a mutation landed between the two awaits.
  const places = await readPlacesFromDatabaseSnapshot(snapshot);
  const skippedPhotos = { count: 0 };
  const budget = { bytes: 0 };
  const backupPlaces = await mapWithBoundedConcurrency(places, PHOTO_CONCURRENCY, (place) =>
    placeToBackupPlace(place, skippedPhotos, budget)
  );
  lastBackupSkippedPhotos = skippedPhotos.count;
  lastBackupWasEntriesOnly = false;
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

export async function pickAndRestoreEncryptedPlacesBackup(source: BackupTarget, options: BackupCreationOptions = {}) {
  const raw = await readBackupSource(source);
  if (!raw.contents) {
    return { canceled: true as const, empty: raw.empty, places: [], restoredDatabase: false };
  }

  return runDataMaintenance(awaitPendingPlaceWrites, async () => {
    // Reserve before conversion; no new user mutation can enter during restore.
    await loadAllPlacesFromDatabase();
    const payload = await parseBackupPayload(raw.contents, options.passphrase);
    if (isDatabaseBackupPayload(payload)) {
      const durableData = await readDurableAppDataFromDatabaseSnapshot(base64ToBytes(payload.database.base64));
      if (!durableData.validSnapshot) throw new Error("BACKUP_IMPORT_UNSUPPORTED");
      const parsed = await databaseBackupToLocalScoutBackup(payload);
      const places = await importBackupPlaces(parsed.places, {}, (converted) => restorePlacesTransaction(durableData, converted));
      return { canceled: false as const, places, restoredDatabase: true };
    }
    const places = await importBackupPlaces(validateLocalScoutBackup(payload).places, {}, (converted, markCommitted) =>
      replaceAllPlacesInDatabase(converted, [], [], markCommitted)
    );
    return { canceled: false as const, places, restoredDatabase: true };
  });
}

export async function sharePlacesWithUsers(places: Place[]) {
  const placesToShare = await loadAllPlacesFromDatabase().catch(() => places);
  const budget = { bytes: 0 };
  const sharedPlaces: LocalScoutSharedPlaces = {
    app: "LocalScout",
    type: "shared-places",
    version: SHARED_PLACES_VERSION,
    exportedAt: new Date().toISOString(),
    places: await mapWithBoundedConcurrency(placesToShare, PHOTO_CONCURRENCY, (place) => placeToSharedPlace(place, budget)),
  };
  const sharedFile = JSON.stringify(sharedPlaces, null, 2);
  assertBackupSize(sharedFile);
  const uri = await writeTextFile(`${BACKUP_FILE_PREFIX}shared-${safeTimestamp()}${SHARED_PLACES_EXTENSION}`, sharedFile);
  await shareFile(uri, SHARED_PLACES_MIME_TYPE, "Share Local Scout entries");
  return uri;
}

export async function pickAndImportSharedPlacesFile() {
  const raw = await pickTextDocument();
  if (!raw) {
    return { canceled: true as const, places: [] };
  }
  return runDataMaintenance(awaitPendingPlaceWrites, async () => {
    const shared = parseSharedPlaces(raw);
    if (!shared.places.every(isValidBackupPlace)) throw new Error("BACKUP_IMPORT_UNSUPPORTED");
    assertPhotoBudget(shared.places);
    const existing = await loadAllPlacesFromDatabase();
    const newPlaces = selectNewSharedPlaces(shared.places, existing);
    const skippedCount = shared.places.length - newPlaces.length;
    if (!newPlaces.length) {
      return { canceled: false as const, places: [], skippedCount };
    }
    // Retain source IDs so another import is a no-op, including after local edits.
    const places = await importBackupPlaces(newPlaces, { clearPrivateFields: true }, (converted) =>
      upsertPlacesInDatabase(converted)
    );
    return { canceled: false as const, places, skippedCount };
  });
}

function selectNewSharedPlaces(incoming: BackupPlace[], existing: Place[]): BackupPlace[] {
  const ids = new Set(existing.map((place) => place.id));
  const identities = new Set(existing.map(sharedPlaceIdentity).filter((key): key is string => key !== undefined));
  return incoming.filter((place) => {
    const id = cleanOptionalText(place.id, 80);
    if (!id) throw new Error("BACKUP_IMPORT_UNSUPPORTED");
    const identity = sharedPlaceIdentity(place);
    const alreadySaved = ids.has(id) || (identity !== undefined && identities.has(identity));
    ids.add(id);
    if (identity !== undefined) identities.add(identity);
    return !alreadySaved;
  });
}

function sharedPlaceIdentity(place: Place | BackupPlace): string | undefined {
  const name = cleanOptionalText(place.name, 90);
  const address = cleanOptionalText(place.location.address, 240);
  const categories = cleanStringArray(place.categories, 20, 60).sort();
  const keywords = cleanStringArray(place.keywords, 20, 60).sort();
  const phones = normalizePhoneNumbers([...(Array.isArray(place.phoneNumbers) ? place.phoneNumbers : []), place.phoneNumber]).slice(0, 8).sort();
  const publicNote = cleanOptionalText(place.publicNote, 1200);
  // Old shared imports used random IDs. Match their public details, excluding
  // device-local photo paths, private notes/ratings and import timestamps.
  // An anonymous pin alone is insufficient to merge different source IDs.
  if (!name && !address && !categories.length && !keywords.length && !phones.length && !publicNote) return undefined;
  return JSON.stringify([
    name,
    clampNumber(place.location.latitude, -90, 90, 30.0444),
    clampNumber(place.location.longitude, -180, 180, 31.2357),
    address,
    sanitizeCountryCode(place.location.countryCode),
    categories,
    keywords,
    phones,
    sanitizeWorkingHours(place.workingHours),
    publicNote,
  ]);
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

async function placeToBackupPlace(place: Place, skippedPhotos?: { count: number }, budget = { bytes: 0 }): Promise<BackupPlace> {
  const photos: BackupPhoto[] = [];
  const menuPhotos: BackupPhoto[] = [];

  for (const uri of place.photos.slice(0, 5)) {
    const backupPhoto = await uriToBackupPhoto(uri);
    // A photo that no longer fits the aggregate budget is skipped and counted;
    // failing here would throw away every place in the backup.
    if (backupPhoto && reservePhotoBytes(budget, backupPhoto.base64)) {
      photos.push(backupPhoto);
    } else if (skippedPhotos) {
      skippedPhotos.count += 1;
    }
  }

  for (const uri of (place.menuPhotos ?? []).slice(0, 5)) {
    const backupPhoto = await uriToBackupPhoto(uri);
    if (backupPhoto && reservePhotoBytes(budget, backupPhoto.base64)) {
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

async function placeToSharedPlace(place: Place, budget: { bytes: number }): Promise<BackupPlace> {
  const backupPlace = await placeToBackupPlace(place, undefined, budget);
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
  options: { regenerateId?: boolean; clearPrivateFields?: boolean; trackPhoto?: (uri: string) => void } = {}
): Promise<Place> {
  const photos: string[] = [];
  const menuPhotos: string[] = [];
  const rawPhotos = Array.isArray(place.photos) ? place.photos : [];
  const rawMenuPhotos = Array.isArray(place.menuPhotos) ? place.menuPhotos : [];
  const rawLocation: Record<string, unknown> = isRecord(place.location) ? place.location : {};
  const now = new Date().toISOString();

  for (const photo of rawPhotos.slice(0, 5)) {
    const uri = await writeImportedPhoto(photo, options.trackPhoto);
    if (uri) {
      photos.push(uri);
    }
  }

  for (const photo of rawMenuPhotos.slice(0, 5)) {
    const uri = await writeImportedPhoto(photo, options.trackPhoto);
    if (uri) {
      menuPhotos.push(uri);
    }
  }

  return {
    id: options.regenerateId ? uuid() : (cleanOptionalText(place.id, 80) ?? uuid()),
    name: cleanOptionalText(place.name, 90),
    addedManually: place.addedManually === true,
    needsPhotoVerification: place.needsPhotoVerification === true,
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

async function writeImportedPhoto(photo: unknown, trackPhoto?: (uri: string) => void) {
  if (!isRecord(photo) || photo.mimeType !== "image/jpeg" || !isSafeBase64(photo.base64, MAX_PHOTO_BYTES)) {
    return undefined;
  }
  const base64 = String(photo.base64);
  const directory = new Directory(Paths.document, "places");
  if (!directory.exists) {
    directory.create({ intermediates: true, idempotent: true });
  }
  const file = new File(directory, `${uuid()}.jpg`);
  trackPhoto?.(file.uri);
  file.write(base64, { encoding: EncodingType.Base64 });
  return file.uri;
}

async function importBackupPlaces(
  places: BackupPlace[],
  options: { regenerateId?: boolean; clearPrivateFields?: boolean },
  commit: (places: Place[], markCommitted: () => void) => Promise<unknown>
) {
  if (!places.every(isValidBackupPlace)) throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  assertPhotoBudget(places);
  const converted = await withPhotoImport(
    (trackPhoto) => mapWithBoundedConcurrency(places, PHOTO_CONCURRENCY, (place) => backupPlaceToPlace(place, { ...options, trackPhoto })),
    commit
  );
  // Cleanup failure cannot roll back files referenced by an already committed restore.
  await cleanupUnreferencedPlacePhotos().catch(() => undefined);
  return converted;
}

async function writeTextFile(filename: string, text: string) {
  const file = new File(Paths.cache, filename);
  file.write(text, { encoding: EncodingType.UTF8 });
  return file.uri;
}

async function writeLocalBackupFile(text: string, retention: number, kind: BackupKind) {
  const directory = await ensureLocalBackupDirectory();
  const file = new File(directory, makeBackupFileName(safeTimestamp(), kind));
  file.write(text, { encoding: EncodingType.UTF8 });
  pruneLocalBackupFiles(directory, kind, retention);
  return file.uri;
}

export async function migrateLocalBackupsToPublicStorage() {
  if (Platform.OS !== "android") return;
  const directory = await ensureLocalBackupDirectory();
  if (!readDirectoryFiles(directory).some(isBackupFileName)) return;
  return withLocalBackupStorage(async () => {
    const folder = await ensureLocalBackupFolder(false);
    const folderKey = await getOrCreateLocalFolderRecoveryKey(folder);
    await migrateLegacyLocalBackups(folder, folderKey);
  });
}

async function migrateLegacyLocalBackups(folder: string, folderKey: LocalFolderRecoveryKey) {
  const directory = await ensureLocalBackupDirectory();
  const savedNames = new Set((await listLocalFolderFiles(folder)).map((file) => file.name));
  const migrationKey = `local_backup_migrated_v1:${folder}`;
  const migratedNames = new Set<string>(JSON.parse(storage.getString(migrationKey) ?? "[]"));
  for (const name of readDirectoryFiles(directory).filter(isBackupFileName)) {
    if (savedNames.has(name) || migratedNames.has(name)) continue;
    const file = new File(directory, name);
    if (file.size > MAX_BACKUP_BYTES) throw new Error("BACKUP_IMPORT_TOO_LARGE");
    let raw = await file.text();
    assertBackupSize(raw);
    const envelope = JSON.parse(raw);
    // Passphrase backups already survive key loss; device-key backups must be
    // re-encrypted without exporting this installation's private device key.
    if (envelope.type !== "encrypted-backup" || envelope.kdf?.name === LOCAL_BACKUP_KDF_NAME || envelope.kdf?.name === LEGACY_BACKUP_KDF_NAME) {
      const payload = await parseBackupPayload(raw);
      raw = JSON.stringify(await encryptBackupPayload(payload, undefined, undefined, folderKey));
      assertBackupSize(raw);
    }
    await writeLocalFolderFile(folder, name, raw);
    savedNames.add(name);
    migratedNames.add(name);
    storage.set(migrationKey, JSON.stringify([...migratedNames]));
    // Retain the original until uninstall; migration never deletes old copies.
  }
}

function pruneLocalBackupFiles(directory: Directory, kind: BackupKind, retention: number) {
  const files = readDirectoryFiles(directory)
    .filter((name) => name.startsWith(BACKUP_FILE_PREFIX) && name.endsWith(BACKUP_EXTENSION))
    .sort()
    .reverse();
  for (const name of backupsToPrune(files, kind, retention)) {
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
    .filter((file) => file.startsWith(BACKUP_FILE_PREFIX) && file.endsWith(BACKUP_EXTENSION))
    .sort()
    .reverse()[0];
  if (!latest) {
    return undefined;
  }
  // CR-08: check the file's size BEFORE reading it into a string.
  const file = new File(directory, latest);
  if (file.size && file.size > MAX_BACKUP_BYTES) {
    throw new Error("BACKUP_IMPORT_TOO_LARGE");
  }
  const raw = await file.text();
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
const MIN_BACKUP_PASSPHRASE_LENGTH = 12;

function assertBackupPassphraseStrength(passphrase?: string) {
  if (passphrase && passphrase.trim().length < MIN_BACKUP_PASSPHRASE_LENGTH) {
    throw new Error("BACKUP_PASSPHRASE_TOO_SHORT");
  }
}

async function encryptBackupPayload(
  backup: LocalScoutBackup | LocalScoutDatabaseBackup,
  passphrase?: string,
  driveKey?: { keyMaterial: string; fileId: string },
  folderKey?: LocalFolderRecoveryKey
): Promise<EncryptedBackupEnvelope> {
  const plaintext = JSON.stringify(backup);
  assertTextBudget(plaintext, MAX_BACKUP_PAYLOAD_BYTES);
  const salt = randomBytes(16);
  const nonce = randomBytes(24);
  const usePassphrase = Boolean(passphrase && passphrase.length > 0);
  assertBackupPassphraseStrength(passphrase);
  const kdfName = usePassphrase ? PASSPHRASE_BACKUP_KDF_NAME : driveKey ? DRIVE_BACKUP_KDF_NAME : folderKey ? LOCAL_FOLDER_BACKUP_KDF_NAME : LOCAL_BACKUP_KDF_NAME;
  const iterations = usePassphrase ? PASSPHRASE_KDF_ITERATIONS : ENCRYPTION_ITERATIONS;
  const keyMaterial = usePassphrase ? passphrase! : (driveKey?.keyMaterial ?? folderKey?.keyMaterial ?? (await getBackupKeyMaterial()));
  const key = await deriveBackupKey(keyMaterial, salt, kdfName, iterations);
  const payload = xchacha20poly1305(key, nonce).encrypt(utf8ToBytes(plaintext));

  return {
    app: "LocalScout",
    type: "encrypted-backup",
    version: ENCRYPTED_BACKUP_VERSION,
    createdAt: backup.exportedAt,
    kdf: {
      name: kdfName,
      iterations,
      salt: bytesToHex(salt),
      ...((driveKey || folderKey) && !usePassphrase ? { keyFileId: (driveKey ?? folderKey)!.fileId } : {}),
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
      envelope.kdf?.name !== LOCAL_FOLDER_BACKUP_KDF_NAME &&
      envelope.kdf?.name !== DRIVE_BACKUP_KDF_NAME &&
      envelope.kdf?.name !== LEGACY_BACKUP_KDF_NAME &&
      envelope.kdf?.name !== PASSPHRASE_BACKUP_KDF_NAME) ||
    envelope.cipher?.name !== "XChaCha20-Poly1305"
  ) {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }

  const salt = safeHexToBytes(envelope.kdf.salt, 16, "BACKUP_IMPORT_UNSUPPORTED");
  const nonce = safeHexToBytes(envelope.cipher.nonce, 24, "BACKUP_IMPORT_UNSUPPORTED");
  if (typeof envelope.payload !== "string" || envelope.payload.length > (MAX_BACKUP_PAYLOAD_BYTES + 16) * 2)
    throw new Error("BACKUP_TOO_LARGE");
  const payload = safeHexToBytes(envelope.payload, undefined, "BACKUP_IMPORT_UNSUPPORTED");
  const iterations = clampNumber(envelope.kdf.iterations, 50_000, 600_000, ENCRYPTION_ITERATIONS);
  let keyMaterial: string;
  if (envelope.kdf.name === PASSPHRASE_BACKUP_KDF_NAME) {
    keyMaterial = passphrase ?? "";
  } else if (envelope.kdf.name === DRIVE_BACKUP_KDF_NAME) {
    const keyFileId = envelope.kdf.keyFileId;
    if (!keyFileId || !/^[A-Za-z0-9_-]{1,256}$/.test(keyFileId)) throw new Error("BACKUP_IMPORT_UNSUPPORTED");
    keyMaterial = await downloadPrivateGoogleDriveRecoveryKey(keyFileId);
  } else if (envelope.kdf.name === LOCAL_FOLDER_BACKUP_KDF_NAME) {
    keyMaterial = await readLocalFolderRecoveryKey(envelope.kdf.keyFileId ?? "");
  } else {
    keyMaterial = await getBackupKeyMaterial();
  }
  const key = await deriveBackupKey(keyMaterial, salt, envelope.kdf.name, iterations);

  try {
    const decrypted = xchacha20poly1305(key, nonce).decrypt(payload);
    return JSON.parse(bytesToUtf8(decrypted));
  } catch {
    throw new Error("BACKUP_IMPORT_DECRYPT_FAILED");
  }
}

let backupKeyPromise: Promise<string> | undefined;
async function getBackupKeyMaterial() {
  if (!backupKeyPromise)
    backupKeyPromise = loadOrCreateBackupKey().finally(() => {
      backupKeyPromise = undefined;
    });
  return backupKeyPromise;
}

async function loadOrCreateBackupKey() {
  const existing = await SecureStore.getItemAsync(BACKUP_KEY_MATERIAL, SECURE_OPTIONS);
  if (existing) {
    return existing;
  }

  const created = bytesToHex(randomBytes(32));
  await SecureStore.setItemAsync(BACKUP_KEY_MATERIAL, created, SECURE_OPTIONS);
  return created;
}

async function deriveBackupKey(keyMaterial: string, salt: Uint8Array, kdfName: string, iterations: number) {
  if (kdfName === LOCAL_BACKUP_KDF_NAME || kdfName === DRIVE_BACKUP_KDF_NAME || kdfName === LOCAL_FOLDER_BACKUP_KDF_NAME) {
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

  if (Platform.OS === "android") {
    const raw = await withLocalBackupStorage(async () => {
      const folder = await ensureLocalBackupFolder(true);
      const available = (await readLatestLocalFolderBackup(folder)) ?? await readLatestLocalBackupFile();
      if (available) return available;
      await requestLocalBackupRestoreAccess();
      return readLatestLocalFolderBackup(folder);
    });
    if (raw) return { empty: false, contents: raw };
    return { empty: true, contents: "" };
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
  const budget = { bytes: 0 };
  return {
    app: "LocalScout",
    version: BACKUP_VERSION,
    exportedAt: backup.exportedAt,
    places: await mapWithBoundedConcurrency(places, PHOTO_CONCURRENCY, (place) => placeToBackupPlace(place, undefined, budget)),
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
    !isSafeBase64(value.database.base64, MAX_DATABASE_BACKUP_BYTES)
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
      base64: value.database.base64 as string,
    },
    places: Array.isArray(value.places) ? (value.places as BackupPlace[]) : undefined,
  };
}

function isDatabaseBackupPayload(value: LocalScoutBackup | LocalScoutDatabaseBackup): value is LocalScoutDatabaseBackup {
  return value.type === "database-backup";
}

// CR-08: cheap pre-decode photo byte accounting (base64 length -> bytes).
function countBackupPlacePhotoBytes(place: unknown): number {
  if (!isRecord(place)) {
    return 0;
  }
  let total = 0;
  for (const key of ["photos", "menuPhotos"]) {
    const list = place[key];
    if (!Array.isArray(list)) {
      continue;
    }
    for (const photo of list) {
      if (isRecord(photo) && typeof photo.base64 === "string") {
        total += Math.floor((photo.base64.length / 4) * 3);
      }
    }
  }
  return total;
}

function isValidBackupPlace(value: unknown): boolean {
  // Minimal structural contract for a restorable place entry: conversion
  // (backupPlaceToPlace) must be able to run on every element, so no null /
  // scalar entries survive validation (CR-01: a bad element previously
  // failed only AFTER the durable commit).
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    value.id.length > 0 &&
    isRecord(value.location) &&
    typeof value.location.latitude === "number" &&
    typeof value.location.longitude === "number"
  );
}

function validateLocalScoutBackup(value: unknown): LocalScoutBackup {
  if (!isRecord(value) || value.app !== "LocalScout" || value.version !== BACKUP_VERSION || !Array.isArray(value.places)) {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }
  if (!value.places.every(isValidBackupPlace)) {
    // CR-01: reject malformed place elements before any durable mutation.
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }
  assertPhotoBudget(value.places as BackupPlace[]);
  return value as LocalScoutBackup;
}

function assertPhotoBudget(places: BackupPlace[]) {
  if (places.reduce((sum, place) => sum + countBackupPlacePhotoBytes(place), 0) > MAX_AGGREGATE_PHOTO_BYTES)
    throw new Error("BACKUP_TOO_LARGE");
}
function assertBackupSize(raw: string) {
  assertTextBudget(raw, MAX_BACKUP_BYTES);
}

function bytesToBase64(bytes: Uint8Array) {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 3 * 8192) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + 3 * 8192))));
  }
  return chunks.join("");
}

function base64ToBytes(value: string) {
  const clean = value.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) {
    throw new Error("BACKUP_IMPORT_UNSUPPORTED");
  }
  // CR-08: allocate the typed array up front. Building a JS number[] first
  // roughly doubles peak memory on multi-hundred-MB payloads.
  const byteCount = Math.floor((clean.length / 4) * 3) - (clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0);
  const bytes = new Uint8Array(byteCount);
  const lookup = new Map("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".split("").map((char, index) => [char, index]));
  let out = 0;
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
    bytes[out++] = (a << 2) | (b >> 4);
    if (c !== undefined) {
      bytes[out++] = ((b & 15) << 4) | (c >> 2);
    }
    if (d !== undefined) {
      bytes[out++] = (((c ?? 0) & 3) << 6) | d;
    }
  }
  return bytes;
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
