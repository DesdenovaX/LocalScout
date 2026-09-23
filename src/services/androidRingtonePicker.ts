import * as IntentLauncher from "expo-intent-launcher";
import { Platform } from "react-native";

const RINGTONE_PICKER_ACTION = "android.intent.action.RINGTONE_PICKER";
const EXTRA_RINGTONE_TYPE = "android.intent.extra.ringtone.TYPE";
const EXTRA_RINGTONE_SHOW_DEFAULT = "android.intent.extra.ringtone.SHOW_DEFAULT";
const EXTRA_RINGTONE_SHOW_SILENT = "android.intent.extra.ringtone.SHOW_SILENT";
const EXTRA_RINGTONE_TITLE = "android.intent.extra.ringtone.TITLE";
const EXTRA_RINGTONE_PICKED_URI = "android.intent.extra.ringtone.PICKED_URI";
const EXTRA_RINGTONE_EXISTING_URI = "android.intent.extra.ringtone.EXISTING_URI";
const DEFAULT_NOTIFICATION_SOUND_URI = "content://settings/system/notification_sound";
const TYPE_NOTIFICATION = 2;

export type PickedRingtone = {
  uri?: string;
  name?: string;
  canceled: boolean;
};

export async function pickNotificationRingtone(title: string): Promise<PickedRingtone> {
  if (Platform.OS !== "android") {
    return { canceled: true };
  }

  const result = await IntentLauncher.startActivityAsync(RINGTONE_PICKER_ACTION, {
    extra: {
      [EXTRA_RINGTONE_TYPE]: TYPE_NOTIFICATION,
      [EXTRA_RINGTONE_SHOW_DEFAULT]: true,
      [EXTRA_RINGTONE_SHOW_SILENT]: false,
      [EXTRA_RINGTONE_TITLE]: title,
      [EXTRA_RINGTONE_EXISTING_URI]: DEFAULT_NOTIFICATION_SOUND_URI,
    },
  });

  if (result.resultCode !== IntentLauncher.ResultCode.Success) {
    return { canceled: true };
  }

  const uri = extractRingtoneUri(result);
  return {
    uri,
    name: uri ? inferRingtoneName(uri) : undefined,
    canceled: false,
  };
}

function extractRingtoneUri(result: IntentLauncher.IntentLauncherResult) {
  const extras = result.extra as Record<string, unknown> | undefined;
  const pickedUri = extras?.[EXTRA_RINGTONE_PICKED_URI];
  if (typeof pickedUri === "string" && pickedUri.trim()) {
    return pickedUri.trim();
  }
  if (typeof result.data === "string" && result.data.trim()) {
    return result.data.trim();
  }
  return undefined;
}

function inferRingtoneName(uri: string) {
  const clean = uri.split("?")[0]?.split("#")[0] ?? uri;
  const lastSegment = clean.split("/").filter(Boolean).pop();
  if (!lastSegment) {
    return "Custom ringtone";
  }
  // decodeURIComponent throws on malformed escapes, and a ringtone label is
  // never worth an exception: fall back to the raw segment, which still
  // names the picked sound.
  let decoded = lastSegment;
  try {
    decoded = decodeURIComponent(lastSegment);
  } catch {
    // Malformed percent-encoding: keep the raw segment.
  }
  return decoded.replace(/[_-]+/g, " ").trim() || "Custom ringtone";
}
