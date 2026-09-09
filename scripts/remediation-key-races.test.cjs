const test = require("node:test");
const assert = require("node:assert/strict");
const { functions, deferred, tick } = require("./test-support.cjs");
test("reset waits for an in-flight credential write then removes it", async () => {
  const write = deferred();
  const keys = new Map();
  let writable = true;
  const api = functions(
    "src/services/aiSettings.ts",
    ["keyOperations", "queueKeyOperation", "saveAiApiKey", "saveAiApiKeyNow", "clearGemmaSettings", "clearGemmaSettingsNow"],
    {
      assertDataWritable: () => {
        if (!writable) throw Error("busy");
      },
      getDataGeneration: () => 0,
      isDataGenerationCurrent: () => writable,
      API_KEYS: { google: "google" },
      AI_PROVIDERS: ["google"],
      LEGACY_API_KEY: "old",
      LEGACY_MODEL_KEY: "oldModel",
      PROVIDER_KEY: "provider",
      SECURE_OPTIONS: {},
      cachedApiKeys: {},
      hydratedProviders: new Set(),
      legacyMigrationComplete: false,
      storage: { remove() {} },
      getAiProvider: () => "google",
      SecureStore: {
        setItemAsync: async (k, v) => {
          await write.promise;
          keys.set(k, v);
        },
        deleteItemAsync: async (k) => {
          keys.delete(k);
        },
      },
    }
  );
  const saving = api.saveAiApiKey("synthetic");
  await tick();
  writable = false;
  const clearing = api.clearGemmaSettings();
  write.resolve();
  await Promise.all([saving, clearing]);
  assert.equal(keys.size, 0);
});
test("concurrent first backups share one generated secure key", async () => {
  const read = deferred();
  let writes = 0;
  const api = functions("src/services/backup.ts", ["backupKeyPromise", "getBackupKeyMaterial", "loadOrCreateBackupKey"], {
    BACKUP_KEY_MATERIAL: "backup",
    SECURE_OPTIONS: {},
    SecureStore: {
      getItemAsync: () => read.promise,
      setItemAsync: async () => {
        writes++;
      },
    },
    bytesToHex: () => "synthetic-key",
    randomBytes: () => new Uint8Array(32),
  });
  const first = api.getBackupKeyMaterial(),
    second = api.getBackupKeyMaterial();
  read.resolve(null);
  assert.equal(await first, await second);
  assert.equal(writes, 1);
});
