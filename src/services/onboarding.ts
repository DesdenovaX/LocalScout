import { storage } from "./storage";

const WELCOME_SETUP_KEY = "welcome_setup_completed";
const AI_SETUP_KEY = "ai_setup_completed";

export function hasCompletedWelcomeSetup() {
  return storage.getBoolean(WELCOME_SETUP_KEY) === true;
}

export function markWelcomeSetupComplete() {
  storage.set(WELCOME_SETUP_KEY, true);
}

export function hasCompletedAiKeySetup() {
  return storage.getBoolean(AI_SETUP_KEY) === true;
}

export function markAiKeySetupComplete() {
  storage.set(AI_SETUP_KEY, true);
}
