import { assertDataWritable, getDataGeneration, isDataGenerationCurrent } from "./dataMaintenance";
import * as SecureStore from "expo-secure-store";
import { storage } from "./storage";

let keyOperations: Promise<unknown> = Promise.resolve();
function queueKeyOperation<T>(task: () => Promise<T>): Promise<T> {
  const next = keyOperations.then(task, task);
  keyOperations = next.catch(() => undefined);
  return next;
}

export const DEFAULT_GEMMA_MODEL = "gemma-4-26b-a4b-it";
export const POWERFUL_GEMMA_MODEL = "gemma-4-31b-it";
export const GEMMA_MODEL_FALLBACK_ORDER = [DEFAULT_GEMMA_MODEL, POWERFUL_GEMMA_MODEL] as const;

export type AiProvider = "google" | "nvidia" | "openrouter";

// CR-23: only providers with implemented, working adapters may be presented
// as ready. NVIDIA/OpenRouter were selectable and accepted keys, but
// generateAiContent always threw for them — configuration looked successful
// while AI silently could not run.
export const AI_PROVIDERS: AiProvider[] = ["google", "nvidia", "openrouter"];

export const SUPPORTED_AI_PROVIDERS: AiProvider[] = ["google"];

export function isAiProviderImplemented(provider: AiProvider): boolean {
  return SUPPORTED_AI_PROVIDERS.includes(provider);
}
export const AI_PROVIDER_KEY_URLS: Record<AiProvider, string> = {
  google: "https://aistudio.google.com/apikey",
  nvidia: "https://build.nvidia.com/",
  openrouter: "https://openrouter.ai/keys",
};

const LEGACY_API_KEY = "gemma_api_key";
const LEGACY_MODEL_KEY = "gemma_model";
const PROVIDER_KEY = "ai_provider";
const API_KEYS: Record<AiProvider, string> = {
  google: "ai_api_key_google",
  nvidia: "ai_api_key_nvidia",
  openrouter: "ai_api_key_openrouter",
};
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const cachedApiKeys: Partial<Record<AiProvider, string>> = {};
const hydratedProviders = new Set<AiProvider>();
let legacyMigrationComplete = false;

export function isAiProvider(value: string | undefined): value is AiProvider {
  return value === "google" || value === "nvidia" || value === "openrouter";
}

export function getAiProvider(): AiProvider {
  const saved = storage.getString(PROVIDER_KEY);
  return isAiProvider(saved) && isAiProviderImplemented(saved) ? saved : "google";
}

export function saveAiProvider(provider: AiProvider) {
  assertDataWritable();
  storage.set(PROVIDER_KEY, provider);
}

export async function hydrateAiSettings() {
  await getAiApiKey();
}

export async function getAiApiKey(provider = getAiProvider()) {
  const generation = getDataGeneration();
  return queueKeyOperation(async () => {
    if (!isDataGenerationCurrent(generation)) return undefined;
    return readAiApiKey(provider);
  });
}

async function readAiApiKey(provider: AiProvider) {
  await migrateLegacyGoogleKey();
  await hydrateProviderKey(provider);
  return cachedApiKeys[provider];
}

export async function hasAiApiKey(provider = getAiProvider()) {
  return Boolean(await getAiApiKey(provider));
}

export async function saveAiApiKey(value: string, provider = getAiProvider()) {
  assertDataWritable();
  const generation = getDataGeneration();
  return queueKeyOperation(async () => {
    if (!isDataGenerationCurrent(generation)) throw new Error("DATA_MAINTENANCE_IN_PROGRESS");
    await saveAiApiKeyNow(value, provider);
  });
}

async function saveAiApiKeyNow(value: string, provider: AiProvider) {
  const trimmed = value.trim();
  if (trimmed) {
    await SecureStore.setItemAsync(API_KEYS[provider], trimmed, SECURE_OPTIONS);
    cachedApiKeys[provider] = trimmed;
  } else {
    await SecureStore.deleteItemAsync(API_KEYS[provider], SECURE_OPTIONS);
    delete cachedApiKeys[provider];
  }
  hydratedProviders.add(provider);
}

export async function loadAiSettings(provider = getAiProvider()) {
  return {
    provider,
    apiKey: (await getAiApiKey(provider)) ?? "",
  };
}

export function isAiProviderReady(provider = getAiProvider()) {
  return provider === "google";
}

export async function clearGemmaSettings() {
  // Reset deletion runs after any already-started key write/migration.
  return queueKeyOperation(clearGemmaSettingsNow);
}

async function clearGemmaSettingsNow() {
  // Attempt every deletion, but never report a successful reset if a key remains.
  const deletions = await Promise.allSettled(
    [...AI_PROVIDERS.map((provider) => API_KEYS[provider]), LEGACY_API_KEY].map((key) => SecureStore.deleteItemAsync(key, SECURE_OPTIONS))
  );
  for (const provider of AI_PROVIDERS) delete cachedApiKeys[provider];
  hydratedProviders.clear();
  if (deletions.some((result) => result.status === "rejected")) throw new Error("RESET_CREDENTIAL_DELETE_FAILED");
  storage.remove(LEGACY_API_KEY);
  storage.remove(LEGACY_MODEL_KEY);
  storage.remove(PROVIDER_KEY);
  for (const provider of AI_PROVIDERS) {
    delete cachedApiKeys[provider];
  }
  hydratedProviders.clear();
  legacyMigrationComplete = true;
}

// Compatibility exports for callers migrated incrementally.
export const hydrateGemmaSettings = hydrateAiSettings;
export const getGemmaApiKey = getAiApiKey;
export const hasGemmaApiKey = hasAiApiKey;
export const saveGemmaApiKey = saveAiApiKey;
export const loadGemmaSettings = loadAiSettings;

async function hydrateProviderKey(provider: AiProvider) {
  if (hydratedProviders.has(provider)) return;
  const secureValue = await SecureStore.getItemAsync(API_KEYS[provider], SECURE_OPTIONS);
  if (secureValue?.trim()) {
    cachedApiKeys[provider] = secureValue.trim();
  }
  hydratedProviders.add(provider);
}

async function migrateLegacyGoogleKey() {
  if (legacyMigrationComplete) return;
  const currentGoogleKey = await SecureStore.getItemAsync(API_KEYS.google, SECURE_OPTIONS);
  const legacySecureKey = await SecureStore.getItemAsync(LEGACY_API_KEY, SECURE_OPTIONS);
  const legacyStorageKey = storage.getString(LEGACY_API_KEY);
  const migratedKey = currentGoogleKey?.trim() || legacySecureKey?.trim() || legacyStorageKey?.trim();

  if (migratedKey && !currentGoogleKey) {
    await SecureStore.setItemAsync(API_KEYS.google, migratedKey, SECURE_OPTIONS);
  }
  if (migratedKey) {
    cachedApiKeys.google = migratedKey;
  }
  await SecureStore.deleteItemAsync(LEGACY_API_KEY, SECURE_OPTIONS).catch(() => undefined);
  storage.remove(LEGACY_API_KEY);
  storage.remove(LEGACY_MODEL_KEY);
  hydratedProviders.add("google");
  legacyMigrationComplete = true;
}
