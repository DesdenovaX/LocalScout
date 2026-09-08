import { getDataGeneration, isDataGenerationCurrent } from "./dataMaintenance";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { storage } from "./storage";
import i18n from "../i18n";
import { Place } from "../types/place";
import { ShoppingItem } from "../types/shoppingItem";
import { requestNotificationPermissionOnce } from "./permissions";
import { getPlaceDisplayName } from "./placeLabels";
import { isExplorerModeEnabled } from "./explorerMode";
import {
  getProximityNotificationChannelId,
  getProximityNotificationSettings,
  getProximityNotificationSoundFile,
  PROXIMITY_SOUND_OPTIONS,
  ProximityNotificationSound,
} from "./notificationSettings";

const NOTIFIED_KEY = "proximity_notifications_v3";
const PROXIMITY_NOTIFICATION_COOLDOWN_MS = 2 * 60 * 60 * 1000;
const ALERT_CHANNEL_ID = "local-scout-alerts-v3";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

if (Platform.OS === "android") {
  void ensureAlertChannel();
  void ensureProximityNotificationChannels();
}

async function ensureAlertChannel() {
  await Notifications.setNotificationChannelAsync(ALERT_CHANNEL_ID, {
    name: "Local Scout alerts",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

export async function ensureProximityNotificationChannels() {
  if (Platform.OS !== "android") {
    return;
  }
  await Promise.all(PROXIMITY_SOUND_OPTIONS.map((option) => ensureProximityNotificationChannel(option.key)));
}

async function ensureProximityNotificationChannel(sound: ProximityNotificationSound) {
  const soundFile = getProximityNotificationSoundFile(sound);
  const channelConfig: Notifications.NotificationChannelInput = {
    // CR-16: the "custom" channel intentionally leaves `sound` unset. A
    // system ringtone content:// URI cannot be attached to a channel
    // (channels accept only bundled assets, and are immutable after
    // creation); the effective path for custom sounds is the channel's
    // system sound settings, which the picker flow opens for the user.
    name: soundFile ? "Nearby place alerts - Home Run" : "Nearby place alerts - custom (system sound settings)",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  };
  if (soundFile) {
    channelConfig.sound = soundFile;
  }
  await Notifications.setNotificationChannelAsync(getProximityNotificationChannelId(sound), channelConfig);
}

export async function requestNotificationPermission() {
  return requestNotificationPermissionOnce();
}

export async function requestNotificationPermissionExplicit() {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || current.canAskAgain === false) {
    return current;
  }
  return Notifications.requestPermissionsAsync();
}

function canNotify(key: string) {
  const raw = storage.getString(NOTIFIED_KEY);
  let notified: Record<string, string> = {};
  if (raw) {
    try {
      notified = JSON.parse(raw) as Record<string, string>;
    } catch {
      notified = {};
    }
  }
  const last = notified[key] ? new Date(notified[key]).getTime() : 0;
  return Date.now() - last > PROXIMITY_NOTIFICATION_COOLDOWN_MS;
}

function markNotified(key: string) {
  const raw = storage.getString(NOTIFIED_KEY);
  let notified: Record<string, string> = {};
  if (raw) {
    try {
      notified = JSON.parse(raw) as Record<string, string>;
    } catch {
      notified = {};
    }
  }
  notified[key] = new Date().toISOString();
  storage.set(NOTIFIED_KEY, JSON.stringify(notified));
}

// Process-wide in-flight gate: overlapping proximity checks (20s interval,
// AppState resume, background task) used to both pass canNotify() before
// either reached markNotified() and schedule duplicate alerts (audit P1).
const inFlightProximityNotifications = new Set<string>();

export async function notifyNearPlace(place: Place, item: ShoppingItem) {
  if (!isExplorerModeEnabled()) {
    await cancelScheduledProximityNotifications();
    return;
  }
  if (!item.notificationsEnabled) {
    return;
  }
  const key = `${place.id}:${item.id}`;
  if (inFlightProximityNotifications.has(key) || !canNotify(key)) {
    return;
  }
  inFlightProximityNotifications.add(key);
  try {
    const permission = await requestNotificationPermission();
    if (!permission.granted) {
      return;
    }
    const settings = getProximityNotificationSettings();
    const soundFile = getProximityNotificationSoundFile(settings.sound);
    await ensureProximityNotificationChannel(settings.sound);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: i18n.t("appName"),
        body: i18n.t("notifications.nearPlace", {
          place: getPlaceDisplayName(place, i18n.t("common.nearby")),
          service: item.serviceName,
        }),
        sound: soundFile ?? true,
        data: { placeId: place.id, itemId: item.id, type: "proximity" },
        priority: Notifications.AndroidNotificationPriority.HIGH,
      },
      trigger: Platform.OS === "android" ? { channelId: getProximityNotificationChannelId(settings.sound) } : null,
    });
    markNotified(key);
  } finally {
    inFlightProximityNotifications.delete(key);
  }
}

export async function cancelScheduledProximityNotifications() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((notification) => {
        const data = notification.content.data as Record<string, unknown> | undefined;
        return data?.type === "proximity";
      })
      .map((notification) => Notifications.cancelScheduledNotificationAsync(notification.identifier))
  );
}

let reminderEpoch = 0;
const itemNotificationVersions = new Map<string, number>();
export async function reconcileShoppingReminders(items: ShoppingItem[], options: { replaceAll?: boolean } = {}) {
  const epoch = options.replaceAll ? ++reminderEpoch : reminderEpoch;
  if (options.replaceAll) {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    if (epoch !== reminderEpoch) return;
    await Promise.all(
      scheduled
        .filter((notification) => notification.content.data?.type === "dueDate")
        .map((notification) => Notifications.cancelScheduledNotificationAsync(notification.identifier))
    );
  }
  for (const item of items.filter((candidate) => !candidate.isCompleted && candidate.notificationsEnabled)) {
    if (epoch !== reminderEpoch) return;
    await scheduleDueDateNotification(item).catch(() => undefined);
  }
}

export async function scheduleDueDateNotification(item: ShoppingItem) {
  const epoch = reminderEpoch;
  const dataGeneration = getDataGeneration();
  const cancellation = cancelScheduledNotificationsForItem(item.id);
  const version = itemNotificationVersions.get(item.id);
  const isCurrent = () =>
    epoch === reminderEpoch && version === itemNotificationVersions.get(item.id) && isDataGenerationCurrent(dataGeneration);
  await cancellation;
  if (!isCurrent() || item.isCompleted || !item.notificationsEnabled || !item.dueDate) {
    return;
  }
  const date = new Date(item.dueDate);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    return;
  }
  const permission = await requestNotificationPermission();
  if (!permission.granted || !isCurrent()) {
    return;
  }
  const identifier = await Notifications.scheduleNotificationAsync({
    content: {
      title: i18n.t("appName"),
      body: i18n.t("notifications.dueDate", { service: item.serviceName }),
      sound: true,
      data: { itemId: item.id, type: "dueDate" },
      priority: Notifications.AndroidNotificationPriority.HIGH,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date,
      channelId: ALERT_CHANNEL_ID,
    },
  });
  if (!isCurrent()) await Notifications.cancelScheduledNotificationAsync(identifier);
}

export async function cancelScheduledNotificationsForItem(itemId: string) {
  itemNotificationVersions.set(itemId, (itemNotificationVersions.get(itemId) ?? 0) + 1);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((notification) => {
        const data = notification.content.data as Record<string, unknown> | undefined;
        return data?.itemId === itemId;
      })
      .map((notification) => Notifications.cancelScheduledNotificationAsync(notification.identifier))
  );
}
