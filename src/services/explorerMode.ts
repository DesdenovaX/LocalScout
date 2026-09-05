import { storage } from "./storage";

export const EXPLORER_MODE_KEY = "background_proximity_alerts_enabled";
const EXPLORER_MODE_INTRO_SEEN_KEY = "explorer_mode_intro_seen";

type ExplorerModeListener = (enabled: boolean) => void;

const listeners = new Set<ExplorerModeListener>();

export function isExplorerModeEnabled() {
  return storage.getBoolean(EXPLORER_MODE_KEY) === true;
}

export function setExplorerModeEnabled(enabled: boolean) {
  storage.set(EXPLORER_MODE_KEY, enabled);
  listeners.forEach((listener) => listener(enabled));
}

export function hasSeenExplorerModeIntro() {
  return storage.getBoolean(EXPLORER_MODE_INTRO_SEEN_KEY) === true;
}

export function markExplorerModeIntroSeen() {
  storage.set(EXPLORER_MODE_INTRO_SEEN_KEY, true);
}

export function subscribeExplorerMode(listener: ExplorerModeListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
