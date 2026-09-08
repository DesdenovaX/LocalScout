import * as Notifications from "expo-notifications";
import * as SQLite from "expo-sqlite";
import { clearGemmaSettings } from "./aiSettings";
import { clearDurableAppDataInDatabase } from "./appDatabase";
import { clearStoredPlacePhotos } from "./photos";
import { clearAllPlacesFromDatabase, loadAllPlacesFromDatabase, replaceAllPlacesInDatabase } from "./placeDatabase";
import { reloadShoppingItemTranslationCache } from "./shoppingItemTranslations";
import { storage } from "./storage";
import { reloadTermTranslationCache } from "./termTranslations";
import { awaitPendingPlaceWrites, usePlacesStore } from "../store/placesStore";
import { runDataMaintenance } from "./dataMaintenance";

const drainPendingPlaceWrites = () => awaitPendingPlaceWrites();
export async function clearPlacesData() {
  await runDataMaintenance(drainPendingPlaceWrites, async () => {
    await clearAllPlacesFromDatabase();
    await clearStoredPlacePhotos();
  });
}
export async function clearPlaceCategoriesData() {
  await runDataMaintenance(drainPendingPlaceWrites, async () => {
    const now = new Date().toISOString();
    const places = await loadAllPlacesFromDatabase();
    await replaceAllPlacesInDatabase(places.map((place) => ({ ...place, categories: [], updatedAt: now })));
  });
}
export async function clearPlaceTagsData() {
  await runDataMaintenance(drainPendingPlaceWrites, async () => {
    const now = new Date().toISOString();
    const places = await loadAllPlacesFromDatabase();
    await replaceAllPlacesInDatabase(places.map((place) => ({ ...place, keywords: [], updatedAt: now })));
  });
}
export async function factoryResetAppData() {
  await runDataMaintenance(drainPendingPlaceWrites, async () => {
    // Fail before clearing durable user data if credentials cannot be removed.
    await clearGemmaSettings();
    // Initialize place tables before one transaction clears all durable tables.
    await loadAllPlacesFromDatabase();
    await clearDurableAppDataInDatabase(true);
    storage.clearAll();
    storage.trim();
    reloadTermTranslationCache();
    reloadShoppingItemTranslationCache();
    await clearStoredPlacePhotos();
    await Notifications.cancelAllScheduledNotificationsAsync();
    await SQLite.deleteDatabaseAsync("local_scout_directory.db").catch(() => undefined);
  });
  usePlacesStore.setState({ lastWriteError: null });
  await usePlacesStore.getState().hydrate();
}
