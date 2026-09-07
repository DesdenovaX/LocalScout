import { Camera } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
import { storage } from "./storage";

const PERMISSION_SETUP_KEY = "permission_setup_completed";

type PermissionLike = {
  granted: boolean;
  canAskAgain?: boolean;
};

type PermissionGetter<T extends PermissionLike> = () => Promise<T>;
type PermissionRequester<T extends PermissionLike> = () => Promise<T>;

export function hasCompletedInitialPermissionSetup() {
  return storage.getBoolean(PERMISSION_SETUP_KEY) === true;
}

function markInitialPermissionSetupComplete() {
  storage.set(PERMISSION_SETUP_KEY, true);
}

async function requestIfAllowed<T extends PermissionLike>(
  getPermission: PermissionGetter<T>,
  requestPermission: PermissionRequester<T>,
  allowPrompt: boolean
) {
  const current = await getPermission();
  if (current.granted || current.canAskAgain === false || !allowPrompt) {
    return current;
  }
  return requestPermission();
}

async function requestFeaturePermission<T extends PermissionLike>(
  getPermission: PermissionGetter<T>,
  requestPermission: PermissionRequester<T>
) {
  // Feature screens own their own prompt: a first-run denial (canAskAgain
  // still true) stays recoverable from the feature UI instead of becoming a
  // permanent in-app dead end (audit P1). requestIfAllowed already skips the
  // OS prompt only for granted or permanently-denied permissions.
  return requestIfAllowed(getPermission, requestPermission, true);
}

export async function runInitialPermissionSetup() {
  if (hasCompletedInitialPermissionSetup()) {
    return;
  }

  const setupRequests = [
    () => requestIfAllowed(Camera.getCameraPermissionsAsync, Camera.requestCameraPermissionsAsync, true),
    () =>
      requestIfAllowed(
        () => ImagePicker.getMediaLibraryPermissionsAsync(false),
        () => ImagePicker.requestMediaLibraryPermissionsAsync(false),
        true
      ),
    async () => {
      const foreground = await requestIfAllowed(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync, true);
      if (foreground.granted) {
        await requestIfAllowed(Location.getBackgroundPermissionsAsync, Location.requestBackgroundPermissionsAsync, true);
      }
    },
    () => requestIfAllowed(Notifications.getPermissionsAsync, Notifications.requestPermissionsAsync, true),
  ];

  for (const request of setupRequests) {
    try {
      await request();
    } catch {
      // Permission setup should never block app startup.
    }
  }
  markInitialPermissionSetupComplete();
}

export function requestCameraPermission() {
  return requestFeaturePermission(Camera.getCameraPermissionsAsync, Camera.requestCameraPermissionsAsync);
}

export function requestMediaLibraryPermission() {
  return requestFeaturePermission(
    () => ImagePicker.getMediaLibraryPermissionsAsync(false),
    () => ImagePicker.requestMediaLibraryPermissionsAsync(false)
  );
}

export function requestForegroundLocationPermission() {
  return requestFeaturePermission(Location.getForegroundPermissionsAsync, Location.requestForegroundPermissionsAsync);
}

export async function getBackgroundLocationPermission() {
  return Location.getBackgroundPermissionsAsync();
}

export async function requestBackgroundLocationPermission() {
  const current = await Location.getBackgroundPermissionsAsync();
  if (current.granted || current.canAskAgain === false) {
    return current;
  }
  return Location.requestBackgroundPermissionsAsync();
}

export function requestNotificationPermissionOnce() {
  return requestFeaturePermission(Notifications.getPermissionsAsync, Notifications.requestPermissionsAsync);
}

export function requestSpeechPermission() {
  return requestIfAllowed(ExpoSpeechRecognitionModule.getPermissionsAsync, ExpoSpeechRecognitionModule.requestPermissionsAsync, true);
}
