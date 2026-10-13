export type BackupKind = "automatic" | "manual";
export const BACKUP_RETENTION = 1;

export const BACKUP_FILE_PREFIX = "localscout-backup-";
export const BACKUP_EXTENSION = ".localscoutbackup";
export const LEGACY_BACKUP_FILE_NAME = "localscout-backup.localscoutbackup";

export function makeBackupFileName(timestamp: string, kind: BackupKind) {
  return `${BACKUP_FILE_PREFIX}${timestamp}-${kind}${BACKUP_EXTENSION}`;
}

export function isBackupFileName(name: string) {
  return name === LEGACY_BACKUP_FILE_NAME || (name.startsWith(BACKUP_FILE_PREFIX) && name.endsWith(BACKUP_EXTENSION));
}

export function getBackupFileKind(name: string): BackupKind {
  // Files created before the two schedules were separated occupy the manual slot.
  return name.endsWith(`-automatic${BACKUP_EXTENSION}`) ? "automatic" : "manual";
}

export function backupsToPrune(sortedNewestFirst: string[], kind: BackupKind, retention: number) {
  return sortedNewestFirst.filter((name) => isBackupFileName(name) && getBackupFileKind(name) === kind).slice(retention);
}
