import { createEncryptedPlacesBackup, BackupTarget } from "./backup";
import { storage } from "./storage";
import { Place } from "../types/place";

export type AutoBackupFrequency = "daily" | "weekly" | "monthly";

export type AutoBackupSettings = {
  localEnabled: boolean;
  googleDriveEnabled: boolean;
  frequency: AutoBackupFrequency;
  retention: 4;
};

export type AutoBackupTargetStatus = {
  lastSuccessAt?: number;
  lastAttemptAt?: number;
  lastError?: string;
};

export type AutoBackupStatus = Record<BackupTarget, AutoBackupTargetStatus>;

const SETTINGS_KEY = "auto_backup_settings_v1";
const STATUS_KEY = "auto_backup_status_v1";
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
  retention: 4,
};

let activeRun: Promise<AutoBackupStatus> | undefined;

export function getAutoBackupSettings(): AutoBackupSettings {
  return parseStoredJson<AutoBackupSettings>(SETTINGS_KEY, DEFAULT_SETTINGS);
}

export function saveAutoBackupSettings(settings: AutoBackupSettings) {
  storage.set(SETTINGS_KEY, JSON.stringify({ ...settings, retention: 4 }));
}

export function getAutoBackupStatus(): AutoBackupStatus {
  return parseStoredJson<AutoBackupStatus>(STATUS_KEY, { local: {}, googleDrive: {} });
}

export function recordAutomaticBackupSuccess(target: BackupTarget, completedAt = Date.now()) {
  const status = getAutoBackupStatus();
  saveStatus({
    ...status,
    [target]: { lastAttemptAt: completedAt, lastSuccessAt: completedAt },
  });
}

export function isAutomaticBackupDue(target: BackupTarget, now = Date.now()) {
  const settings = getAutoBackupSettings();
  const enabled = target === "local" ? settings.localEnabled : settings.googleDriveEnabled;
  if (!enabled) return false;

  const targetStatus = getAutoBackupStatus()[target];
  if (targetStatus.lastSuccessAt && now - targetStatus.lastSuccessAt < FREQUENCY_MS[settings.frequency]) {
    return false;
  }
  if (targetStatus.lastAttemptAt && now - targetStatus.lastAttemptAt < RETRY_DELAY_MS) {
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
    status = {
      ...status,
      [target]: { ...status[target], lastAttemptAt: now, lastError: undefined },
    };
    saveStatus(status);
    try {
      // CR-06: automatic backups deliberately use the Drive-protected path
      // (device-key encryption) — a user passphrase is never persisted, so
      // unattended backups cannot lock the user out of their own backup.
      // Manual backups accept the optional passphrase from the UI.
      await createEncryptedPlacesBackup(places, target, {
        interactive: false,
        retention: settings.retention,
        kind: "automatic",
      });
      status = {
        ...status,
        [target]: { lastAttemptAt: now, lastSuccessAt: Date.now() },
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
