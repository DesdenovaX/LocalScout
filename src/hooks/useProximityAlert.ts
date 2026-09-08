import { createTrackingController } from "../services/trackingController";
import { useEffect } from "react";
import { AppState, AppStateStatus } from "react-native";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { cancelScheduledProximityNotifications, notifyNearPlace } from "../services/notifications";
import { distanceMeters, getCurrentLocation, requestBackgroundLocation } from "../services/location";
import { usePlacesStore } from "../store/placesStore";
import { useShoppingListStore } from "../store/shoppingListStore";
import { matchesKeyword } from "../services/fuzzyMatch";
import { getPlaceSearchTerms } from "../services/placeLabels";
import { getBestShoppingCategory } from "../services/shoppingIntent";
import { getProximityNotificationRange } from "../services/notificationSettings";
import { loadNearbyPlacesFromDatabase } from "../services/placeDatabase";
import { isExplorerModeEnabled } from "../services/explorerMode";
import { useExplorerModeEnabled } from "./useExplorerMode";
import type { Place } from "../types/place";
import type { ShoppingItem } from "../types/shoppingItem";

const TASK_NAME = "LOCAL_SCOUT_PROXIMITY_ALERT";
const FOREGROUND_CHECK_MS = 20_000;

TaskManager.defineTask(TASK_NAME, async ({ data, error }) => {
  if (error || !data) {
    return;
  }
  const locations = (data as { locations?: Location.LocationObject[] }).locations ?? [];
  const current = locations[0]?.coords;
  if (!current) {
    return;
  }
  const currentLocation = {
    latitude: current.latitude,
    longitude: current.longitude,
  };
  await checkProximityAtLocation(currentLocation);
});

const trackingController = createTrackingController({
  isStarted: () => Location.hasStartedLocationUpdatesAsync(TASK_NAME),
  requestPermission: async () => (await requestBackgroundLocation()).granted,
  start: () =>
    Location.startLocationUpdatesAsync(TASK_NAME, {
      accuracy: Location.Accuracy.Balanced,
      distanceInterval: 35,
      deferredUpdatesDistance: 35,
      deferredUpdatesInterval: 30_000,
      pausesUpdatesAutomatically: false,
      foregroundService: {
        notificationTitle: "Local Scout",
        notificationBody: "Checking nearby saved places.",
      },
    }),
  stop: () => Location.stopLocationUpdatesAsync(TASK_NAME),
  cancelNotifications: cancelScheduledProximityNotifications,
});

export function useProximityAlert() {
  const itemCount = useShoppingListStore((state) => state.getNotificationItems().length);
  const explorerModeEnabled = useExplorerModeEnabled();

  useEffect(() => {
    void trackingController.setDesired(explorerModeEnabled && itemCount > 0).catch(() => undefined);
    return () => {
      void trackingController.setDesired(false).catch(() => undefined);
    };
  }, [explorerModeEnabled, itemCount]);

  useEffect(() => {
    if (!explorerModeEnabled || itemCount === 0) {
      return undefined;
    }
    let canceled = false;
    let appState: AppStateStatus = AppState.currentState;
    const checkNow = async () => {
      if (appState !== "active") {
        return;
      }
      if (!isExplorerModeEnabled()) {
        await cancelScheduledProximityNotifications();
        return;
      }
      const currentLocation = await getCurrentLocation({
        preferFast: true,
        preferFresh: true,
        maxCacheAgeMs: 30_000,
        requiredAccuracy: 120,
        timeoutMs: 8_000,
      });
      if (!canceled && currentLocation) {
        await checkProximityAtLocation(currentLocation);
      }
    };
    void checkNow();
    const interval = setInterval(() => void checkNow(), FOREGROUND_CHECK_MS);
    const subscription = AppState.addEventListener("change", (nextState) => {
      appState = nextState;
      if (nextState === "active") {
        void checkNow();
      }
    });
    return () => {
      canceled = true;
      subscription.remove();
      clearInterval(interval);
    };
  }, [explorerModeEnabled, itemCount]);
}

async function checkProximityAtLocation(currentLocation: { latitude: number; longitude: number }) {
  if (!isExplorerModeEnabled()) {
    await cancelScheduledProximityNotifications();
    return;
  }
  const items = useShoppingListStore.getState().getNotificationItems();
  const radiusMeters = getProximityNotificationRange();
  const memoryPlaces = usePlacesStore.getState().places;
  let places = memoryPlaces;
  try {
    const nearbyPlaces = await loadNearbyPlacesFromDatabase(currentLocation, radiusMeters, 1000);
    if (nearbyPlaces.length > 0) {
      places = mergePlacesById(nearbyPlaces, memoryPlaces);
    }
  } catch {
    places = memoryPlaces;
  }

  // Pre-filter by distance ONCE per run and precompute each candidate's
  // search terms once (audit P2): previously every item re-computed
  // distanceMeters and getPlaceSearchTerms for every place —
  // O(items x places) fuzzy work every 20 seconds.
  const candidates = places
    .filter((candidate) => distanceMeters(currentLocation, candidate.location) <= radiusMeters)
    .map((candidate) => ({ place: candidate, terms: getPlaceSearchTerms(candidate) }));

  if (candidates.length === 0 || items.length === 0) {
    return;
  }

  for (const item of items) {
    const itemTerms = getItemProximityTerms(item);
    if (itemTerms.length === 0) {
      continue;
    }
    const match = candidates.find((candidate) => itemTerms.some((term) => matchesKeyword(term, candidate.terms)));
    if (match) {
      await notifyNearPlace(match.place, item);
    }
  }
}

function getItemProximityTerms(item: ShoppingItem) {
  const inferredCategory = getBestShoppingCategory(item.serviceName, item.linkedKeyword);
  return uniqueCleanTerms([item.linkedKeyword, inferredCategory, item.serviceName]);
}

function uniqueCleanTerms(values: (string | undefined)[]) {
  const seen = new Set<string>();
  return values
    .map((value) => value?.trim())
    .filter((value): value is string => Boolean(value))
    .filter((value) => {
      const key = value.toLocaleLowerCase();
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
}

function mergePlacesById(primary: Place[], fallback: Place[]) {
  const byId = new Map(primary.map((place) => [place.id, place]));
  fallback.forEach((place) => {
    if (!byId.has(place.id)) {
      byId.set(place.id, place);
    }
  });
  return Array.from(byId.values());
}
