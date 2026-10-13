import * as Location from "expo-location";
import { Platform } from "react-native";
import { PlaceLocation } from "../types/place";
import { openTrustedUrl } from "./linking";
import { requestBackgroundLocationPermission, requestForegroundLocationPermission } from "./permissions";

export async function requestForegroundLocation() {
  return requestForegroundLocationPermission();
}

export async function requestBackgroundLocation() {
  return requestBackgroundLocationPermission();
}

type CurrentLocationOptions = {
  preferFast?: boolean;
  preferFresh?: boolean;
  maxCacheAgeMs?: number;
  requiredAccuracy?: number;
  requireAccurate?: boolean;
  timeoutMs?: number;
  accuracy?: Location.Accuracy;
};

export async function getCurrentLocation(options: CurrentLocationOptions = {}): Promise<PlaceLocation | undefined> {
  const permission = await requestForegroundLocation();
  if (!permission.granted) {
    return undefined;
  }
  const maxCacheAgeMs = options.maxCacheAgeMs ?? 60_000;
  const requiredAccuracy = options.requiredAccuracy ?? 150;
  if (options.preferFast && !options.preferFresh) {
    const cached = await Location.getLastKnownPositionAsync({
      maxAge: maxCacheAgeMs,
      requiredAccuracy,
    });
    if (cached) {
      return toPlaceLocation(cached);
    }
  }

  const currentLocationPromise = Location.getCurrentPositionAsync({
    accuracy: options.accuracy ?? (options.preferFast ? Location.Accuracy.Balanced : Location.Accuracy.High),
  });
  const location = await withTimeout(currentLocationPromise, options.timeoutMs ?? (options.preferFast ? 8_000 : 12_000));
  if (!location) {
    const fallback = await Location.getLastKnownPositionAsync({
      maxAge: options.preferFresh ? 30_000 : 5 * 60_000,
      requiredAccuracy: options.requireAccurate ? requiredAccuracy : options.preferFresh ? 100 : undefined,
    });
    return fallback ? toPlaceLocation(fallback) : undefined;
  }
  if (options.requireAccurate && (location.coords.accuracy === null || !Number.isFinite(location.coords.accuracy) || location.coords.accuracy > requiredAccuracy)) return undefined;
  return toPlaceLocation(location);
}

function toPlaceLocation(location: Location.LocationObject): PlaceLocation {
  return {
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
  };
}

export function sanitizeCountryCode(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }
  const clean = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(clean) ? clean : undefined;
}

export async function enrichLocationCountry(location: PlaceLocation): Promise<PlaceLocation> {
  const existingCountryCode = sanitizeCountryCode(location.countryCode);
  if (existingCountryCode) {
    return { ...location, countryCode: existingCountryCode };
  }

  try {
    const addresses = await Location.reverseGeocodeAsync({
      latitude: location.latitude,
      longitude: location.longitude,
    });
    const countryCode = sanitizeCountryCode(addresses[0]?.isoCountryCode);
    return countryCode ? { ...location, countryCode } : location;
  } catch {
    return location;
  }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(undefined), timeoutMs);
    promise
      .then((value) => resolve(value))
      .catch(() => resolve(undefined))
      .finally(() => clearTimeout(timeout));
  });
}

export function distanceMeters(a: PlaceLocation, b: PlaceLocation) {
  const earthRadius = 6371000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(b.latitude - a.latitude);
  const deltaLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h = Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

export function openLocationInMaps(location: PlaceLocation) {
  if (!Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) {
    return false;
  }
  const query = `${location.latitude},${location.longitude}`;
  const url = Platform.select({
    ios: `http://maps.apple.com/?ll=${query}`,
    android: `geo:${query}?q=${query}`,
    default: `https://www.google.com/maps/search/?api=1&query=${query}`,
  });
  return openTrustedUrl(url, ["geo", "http", "https"]);
}
