import { createEncryptedPlacesBackup, BackupTarget } from "./backup";
import { storage } from "./storage";
import { Place } from "../types/place";

export type AutoBackupFrequency = "daily" | "weekly" | "monthly";

export type AutoBackupSettings = {
  localEnabled: boolean;
  googleDriveEnabled: boolean;
  frequency: AutoBackupFrequency;
  retention: 1;
};

export type AutoBackupTargetStatus = {
  lastSuccessAt?: number;
  lastAttemptAt?: number;
  lastError?: string;
  cleanupWarning?: boolean;
};

export type AutoBackupStatus = Record<BackupTarget, AutoBackupTargetStatus>;

const SETTINGS_KEY = "auto_backup_settings_v1";
const STATUS_KEY = "auto_backup_status_v1";
const DRIVE_RECOVERY_READY_KEY = "drive_recovery_key_backup_v1_ready";
const DRIVE_RECOVERY_ATTEMPT_KEY = "drive_recovery_key_backup_v1_attempt_at";
const RETRY_DELAY_MS = 6 * 60 * 60 * 1000;
const FREQUENCY_MS: Record<AutoBackupFrequency, number> = {
  daily: 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
};

const DEFAULT_SETTINGS: AutoBackupSettings = {
  localEnabled: false,
  googleDriveEnabled: false,
  frequency: "daily",
  retention: 1,
};

let activeRun: Promise<AutoBackupStatus> | undefined;

export function getAutoBackupSettings(): AutoBackupSettings {
  return { ...parseStoredJson<AutoBackupSettings>(SETTINGS_KEY, DEFAULT_SETTINGS), retention: 1 };
}

export function saveAutoBackupSettings(settings: AutoBackupSettings) {
  storage.set(SETTINGS_KEY, JSON.stringify({ ...settings, retention: 1 }));
}

export async function disableGoogleDriveAutomaticBackups() {
  const settings = getAutoBackupSettings();
  if (settings.googleDriveEnabled) {
    saveAutoBackupSettings({ ...settings, googleDriveEnabled: false });
  }
  // Let an already-running automatic backup settle before deleting the Drive
  // files, so it cannot recreate one after the user confirms deletion.
  if (activeRun) await activeRun.catch(() => undefined);
}

export function clearGoogleDriveAutomaticBackupStatus() {
  const status = getAutoBackupStatus();
  saveStatus({ ...status, googleDrive: {} });
  storage.remove(DRIVE_RECOVERY_READY_KEY);
  storage.remove(DRIVE_RECOVERY_ATTEMPT_KEY);
}

export function getAutoBackupStatus(): AutoBackupStatus {
  return parseStoredJson<AutoBackupStatus>(STATUS_KEY, { local: {}, googleDrive: {} });
}

export function recordAutomaticBackupSuccess(target: BackupTarget, completedAt = Date.now(), cleanupWarning = false) {
  const status = getAutoBackupStatus();
  saveStatus({
    ...status,
    [target]: { lastAttemptAt: completedAt, lastSuccessAt: completedAt, cleanupWarning },
  });
  if (target === "googleDrive") storage.set(DRIVE_RECOVERY_READY_KEY, "1");
}

export function isAutomaticBackupDue(target: BackupTarget, now = Date.now()) {
  const settings = getAutoBackupSettings();
  const enabled = target === "local" ? settings.localEnabled : settings.googleDriveEnabled;
  if (!enabled) return false;

  const targetStatus = getAutoBackupStatus()[target];
  if (target === "googleDrive" && storage.getString(DRIVE_RECOVERY_READY_KEY) !== "1") {
    const migrationAttempt = Number(storage.getString(DRIVE_RECOVERY_ATTEMPT_KEY) || 0);
    return !migrationAttempt || now - migrationAttempt >= RETRY_DELAY_MS;
  }
  if (targetStatus.lastAttemptAt && now - targetStatus.lastAttemptAt < RETRY_DELAY_MS) {
    return false;
  }
  if (targetStatus.lastSuccessAt && now - targetStatus.lastSuccessAt < FREQUENCY_MS[settings.frequency]) {
    return false;
  }
  return true;
}

export function runDueAutomaticBackups(places: Place[]) {
  if (activeRun) return activeRun;
  activeRun = runDueAutomaticBackupsInternal(places).finally(() => {
    activeRun = undefined;
  });
  return activeRun;
}

async function runDueAutomaticBackupsInternal(places: Place[]) {
  const now = Date.now();
  const settings = getAutoBackupSettings();
  const dueTargets: BackupTarget[] = (["local", "googleDrive"] as const).filter((target) => isAutomaticBackupDue(target, now));
  let status = getAutoBackupStatus();

  for (const target of dueTargets) {
    if (target === "googleDrive" && storage.getString(DRIVE_RECOVERY_READY_KEY) !== "1") {
      storage.set(DRIVE_RECOVERY_ATTEMPT_KEY, String(now));
    }
    status = {
      ...status,
      [target]: { ...status[target], lastAttemptAt: now, lastError: undefined },
    };
    saveStatus(status);
    try {
      // Local backups use the public Downloads/LocalScout folder and its
      // recovery key. Background work never opens a picker. Drive backups
      // use the recovery key in the private Drive app folder.
      const result = await createEncryptedPlacesBackup(places, target, {
        interactive: false,
        retention: settings.retention,
        kind: "automatic",
      });
      status = {
        ...status,
        [target]: { lastAttemptAt: now, lastSuccessAt: Date.now(), cleanupWarning: result.cleanupWarning },
      };
    } catch (error) {
      status = {
        ...status,
        [target]: {
          ...status[target],
          lastError: error instanceof Error ? error.message : String(error),
        },
      };
    }
    saveStatus(status);
    if (target === "googleDrive" && !status[target].lastError) storage.set(DRIVE_RECOVERY_READY_KEY, "1");
  }
  return status;
}

function saveStatus(status: AutoBackupStatus) {
  storage.set(STATUS_KEY, JSON.stringify(status));
}

function parseStoredJson<T>(key: string, fallback: T): T {
  const stored = storage.getString(key);
  if (!stored) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(stored) as Partial<T>) };
  } catch {
    return fallback;
  }
}
