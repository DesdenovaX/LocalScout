import { NativeModules, Platform } from "react-native";
import { bytesToHex, randomBytes } from "@noble/ciphers/utils.js";
import { v4 as uuid } from "uuid";
import { MAX_BACKUP_BYTES } from "./backupLimits";
import { BackupKind, backupsToPrune, isBackupFileName } from "./backupFilePolicy";

export const LOCAL_BACKUP_FOLDER = "Downloads/LocalScout";
const RECOVERY_KEY_PREFIX = "localscout-recovery-key-";
export type LocalFolderRecoveryKey = { fileId: string; keyMaterial: string };
type FolderFile = { name: string; uri: string; size: number };
type PublicBackupStorage = {
  listFiles(): Promise<FolderFile[]>;
  writeFile(name: string, text: string): Promise<string>;
  readFile(uri: string, limit: number): Promise<string>;
  deleteFile(uri: string): Promise<void>;
  requestRestoreAccess(): Promise<void>;
};
let localOperation: Promise<unknown> = Promise.resolve();

function nativeStorage(): PublicBackupStorage {
  const module = NativeModules.LocalScoutBackupStorage as PublicBackupStorage | undefined;
  if (!module) throw new Error("LOCAL_BACKUP_STORAGE_UNAVAILABLE");
  return module;
}

// Manual and automatic operations share one queue, including key creation and
// retention. A second backup must not race the first key or file write.
export function withLocalBackupStorage<T>(operation: () => Promise<T>): Promise<T> {
  const next = localOperation.then(operation, operation);
  localOperation = next.catch(() => undefined);
  return next;
}

export async function ensureLocalBackupFolder(interactive: boolean) {
  if (Platform.OS === "android" && Number(Platform.Version) < 29 && interactive) {
    await nativeStorage().requestRestoreAccess();
  }
  // MediaStore creates Downloads/LocalScout automatically on the first write.
  await nativeStorage().listFiles();
  return LOCAL_BACKUP_FOLDER;
}

export async function listLocalFolderFiles(_folder: string): Promise<FolderFile[]> {
  return nativeStorage().listFiles();
}

function recoveryKeyFileName(fileId: string) {
  if (!/^[a-f0-9-]{36}$/i.test(fileId)) throw new Error("LOCAL_BACKUP_KEY_INVALID");
  return `${RECOVERY_KEY_PREFIX}${fileId}.json`;
}

export async function readLocalFolderRecoveryKey(fileId: string): Promise<string> {
  const name = recoveryKeyFileName(fileId);
  const file = (await listLocalFolderFiles(LOCAL_BACKUP_FOLDER)).find((entry) => entry.name === name);
  if (!file) throw new Error("LOCAL_BACKUP_KEY_MISSING");
  const raw = await readLocalFolderFile(file.uri, 2048);
  let parsed: Record<string, unknown>;
  try { parsed = JSON.parse(raw); }
  catch { throw new Error("LOCAL_BACKUP_KEY_INVALID"); }
  if (!parsed || parsed.app !== "LocalScout" || parsed.type !== "local-recovery-key" || parsed.version !== 1 ||
      parsed.fileId !== fileId || typeof parsed.keyMaterial !== "string" || !/^[a-f0-9]{64}$/i.test(parsed.keyMaterial)) {
    throw new Error("LOCAL_BACKUP_KEY_INVALID");
  }
  return parsed.keyMaterial;
}

export async function getOrCreateLocalFolderRecoveryKey(folder: string): Promise<LocalFolderRecoveryKey> {
  const files = await listLocalFolderFiles(folder);
  const existing = files.filter((file) => file.name.startsWith(RECOVERY_KEY_PREFIX) && file.name.endsWith(".json")).sort((a, b) => a.name.localeCompare(b.name))[0];
  if (existing) {
    const fileId = existing.name.slice(RECOVERY_KEY_PREFIX.length, -5);
    return { fileId, keyMaterial: await readLocalFolderRecoveryKey(fileId) };
  }
  const key = { fileId: uuid(), keyMaterial: bytesToHex(randomBytes(32)) };
  await writeLocalFolderFile(folder, recoveryKeyFileName(key.fileId), JSON.stringify({
    app: "LocalScout", type: "local-recovery-key", version: 1, ...key,
  }));
  return key;
}

export async function writeLocalFolderFile(_folder: string, name: string, text: string) {
  // The native module verifies the write before publishing the Downloads row,
  // and removes only its own partial file if writing or verification fails.
  return nativeStorage().writeFile(name, text);
}

export async function readLocalFolderFile(uri: string, limit = MAX_BACKUP_BYTES) {
  return nativeStorage().readFile(uri, limit);
}

export async function readLatestLocalFolderBackup(folder: string) {
  const latest = (await listLocalFolderFiles(folder)).filter((file) => isBackupFileName(file.name))
    .sort((a, b) => b.name.localeCompare(a.name))[0];
  return latest ? readLocalFolderFile(latest.uri) : undefined;
}

export async function requestLocalBackupRestoreAccess() {
  // After reinstall Android's picker authorizes only Downloads/LocalScout.
  // The persisted SAF grant then lets backup, restore and retention find files
  // automatically for the rest of this installation.
  await nativeStorage().requestRestoreAccess();
}

export async function pruneLocalFolderBackups(folder: string, kind: BackupKind, retention: number) {
  const files = (await listLocalFolderFiles(folder)).filter((file) => isBackupFileName(file.name))
    .sort((a, b) => b.name.localeCompare(a.name));
  const prune = new Set(backupsToPrune(files.map((file) => file.name), kind, retention));
  let cleanupWarning = false;
  for (const file of files.filter((entry) => prune.has(entry.name))) {
    await nativeStorage().deleteFile(file.uri).catch(() => { cleanupWarning = true; });
  }
  return cleanupWarning;
}
