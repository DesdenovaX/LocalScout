import { storage } from "./storage";

export type ProximityNotificationSound = "default" | "custom";

export type ProximityNotificationSettings = {
  rangeMeters: number;
  rangeIsCustom: boolean;
  sound: ProximityNotificationSound;
  customSoundUri?: string;
  customSoundName?: string;
};

export const PROXIMITY_RANGE_OPTIONS = [100, 200, 300, 500, 750, 1000] as const;

export const PROXIMITY_SOUND_OPTIONS: {
  key: ProximityNotificationSound;
  labelKey: string;
  fileName?: string;
}[] = [
  { key: "default", labelKey: "notifications.soundDefault", fileName: "localscout_default.mp3" },
  { key: "custom", labelKey: "notifications.soundCustom" },
];

const RANGE_KEY = "proximity_notification_range_meters";
const RANGE_CUSTOM_KEY = "proximity_notification_range_custom";
const SOUND_KEY = "proximity_notification_sound";
const CUSTOM_SOUND_URI_KEY = "proximity_notification_custom_sound_uri";
const CUSTOM_SOUND_NAME_KEY = "proximity_notification_custom_sound_name";
const DEFAULT_RANGE_METERS = 300;
const DEFAULT_SOUND: ProximityNotificationSound = "default";
const DEFAULT_SOUND_FILE = "localscout_default.mp3";

export function getProximityNotificationSettings(): ProximityNotificationSettings {
  const rangeMeters = getProximityNotificationRange();
  const storedCustomSelection = storage.getBoolean(RANGE_CUSTOM_KEY);
  return {
    rangeMeters,
    rangeIsCustom: storedCustomSelection ?? !PROXIMITY_RANGE_OPTIONS.some((option) => option === rangeMeters),
    sound: getProximityNotificationSound(),
    customSoundUri: getProximityNotificationCustomSoundUri(),
    customSoundName: getProximityNotificationCustomSoundName(),
  };
}

export function getProximityNotificationRange() {
  const stored = storage.getNumber(RANGE_KEY);
  return sanitizeRangeMeters(stored);
}

export function saveProximityNotificationRange(rangeMeters: number, isCustom = false) {
  storage.set(RANGE_KEY, sanitizeRangeMeters(rangeMeters));
  storage.set(RANGE_CUSTOM_KEY, isCustom);
}

export function getProximityNotificationSound() {
  return sanitizeSound(storage.getString(SOUND_KEY));
}

export function saveProximityNotificationSound(sound: ProximityNotificationSound) {
  storage.set(SOUND_KEY, sanitizeSound(sound));
}

export function saveProximityNotificationCustomSound(uri: string, name: string) {
  storage.set(CUSTOM_SOUND_URI_KEY, uri);
  storage.set(CUSTOM_SOUND_NAME_KEY, name);
  storage.set(SOUND_KEY, "custom");
}

export function getProximityNotificationCustomSoundUri() {
  return storage.getString(CUSTOM_SOUND_URI_KEY) || undefined;
}

export function getProximityNotificationCustomSoundName() {
  return storage.getString(CUSTOM_SOUND_NAME_KEY) || undefined;
}

export function getProximityNotificationSoundFile(sound = getProximityNotificationSound()) {
  if (sound === "custom") {
    return undefined;
  }
  return PROXIMITY_SOUND_OPTIONS.find((option) => option.key === sound)?.fileName;
}

// CR-16: a system ringtone content:// URI cannot be attached to an
// expo-notifications channel sound (channels accept only bundled assets and
// are immutable once created). The effective custom-sound path on Android is
// the channel's system settings screen. This intent opens it directly.
export function channelSettingsIntent(): string {
  return "android.settings.CHANNEL_NOTIFICATION_SETTINGS";
}

export function channelSettingsExtras(): Record<string, string> {
  return {
    "android.provider.extra.CHANNEL_ID": getProximityNotificationChannelId("custom"),
    "android.provider.extra.APP_PACKAGE": "com.itwrx.localscout",
  };
}

export function getProximityNotificationChannelId(sound = getProximityNotificationSound()) {
  return `local-scout-proximity-${sound}-v5`;
}

export function getDefaultProximityNotificationSoundName() {
  return DEFAULT_SOUND_FILE;
}

function sanitizeRangeMeters(value: unknown) {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return DEFAULT_RANGE_METERS;
  }
  const rounded = Math.round(numeric);
  const min = PROXIMITY_RANGE_OPTIONS[0];
  const max = PROXIMITY_RANGE_OPTIONS[PROXIMITY_RANGE_OPTIONS.length - 1];
  return Math.min(max, Math.max(min, rounded));
}

function sanitizeSound(value: unknown): ProximityNotificationSound {
  if (value === "custom") {
    return "custom";
  }
  if (value === "default" || value === "homeRun" || value === "system") {
    return DEFAULT_SOUND;
  }
  return DEFAULT_SOUND;
}
