import * as Notifications from "expo-notifications";
import * as SQLite from "expo-sqlite";
import { clearGemmaSettings } from "./aiSettings";
import { clearDurableAppDataInDatabase } from "./appDatabase";
import { clearStoredPlacePhotos } from "./photos";
import { clearAllPlacesFromDatabase, loadAllPlacesFromDatabase, replaceAllPlacesInDatabase } from "./placeDatabase";
import { storage } from "./storage";

const LEGACY_DIRECTORY_DATABASE_NAME = "local_scout_directory.db";

export async function clearPlacesData() {
  await clearAllPlacesFromDatabase();
  try {
    clearStoredPlacePhotos();
  } catch {
    // Place rows are the source of truth; stale photo files should not block a reset.
  }
}

export async function clearPlaceCategoriesData() {
  const now = new Date().toISOString();
  const places = await loadAllPlacesFromDatabase();
  await replaceAllPlacesInDatabase(places.map((place) => ({ ...place, categories: [], updatedAt: now })));
}

export async function clearPlaceTagsData() {
  const now = new Date().toISOString();
  const places = await loadAllPlacesFromDatabase();
  await replaceAllPlacesInDatabase(places.map((place) => ({ ...place, keywords: [], updatedAt: now })));
}

export async function factoryResetAppData() {
  await clearPlacesData();
  await clearDurableAppDataInDatabase();
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
  await SQLite.deleteDatabaseAsync(LEGACY_DIRECTORY_DATABASE_NAME).catch(() => undefined);
  await clearGemmaSettings();
  storage.clearAll();
  storage.trim();
}
