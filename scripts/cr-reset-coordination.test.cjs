const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-10: reset drains the place write queue before clearing data", () => {
  const source = read("src/services/dataReset.ts");
  // A queued write landing after clearAllPlacesFromDatabase would repopulate
  // the cleared table, so every reset path must quiesce the queue first.
  assert.match(source, /awaitPendingPlaceWrites\(\)/, "reset must drain pending place writes before touching SQLite");
  const waitIdx = source.indexOf("awaitPendingPlaceWrites()");
  const clearIdx = source.indexOf("await clearAllPlacesFromDatabase()");
  assert.ok(waitIdx !== -1 && clearIdx !== -1, "both steps must exist");
  assert.ok(waitIdx < clearIdx, "awaitPendingPlaceWrites must run BEFORE the clear");
});

test("CR-10: factory reset invalidates the module-level translation caches", () => {
  const source = read("src/services/dataReset.ts");
  // factoryResetAppData clears the durable store but leaves the module-level
  // dictionaries live: stale custom translations stay visible and a later
  // save can write the stale dictionary back. Reset must reload them through
  // the existing reload exports so they observe the cleared durable store.
  const factoryStart = source.indexOf("export async function factoryResetAppData");
  assert.ok(factoryStart !== -1, "factoryResetAppData must exist");
  const factory = source.slice(factoryStart);
  assert.match(factory, /reloadTermTranslationCache\(\)/, "factory reset must reload the term translation cache");
  assert.match(factory, /reloadShoppingItemTranslationCache\(\)/, "factory reset must reload the shopping item translation cache");
  // Cache invalidation must happen after storage.clearAll() so the reload
  // observes the cleared durable store, not the pre-reset contents.
  const clearAllIdx = factory.indexOf("storage.clearAll()");
  const termReloadIdx = factory.indexOf("reloadTermTranslationCache()");
  const shoppingReloadIdx = factory.indexOf("reloadShoppingItemTranslationCache()");
  assert.ok(clearAllIdx !== -1, "storage.clearAll must exist");
  assert.ok(
    termReloadIdx > clearAllIdx && shoppingReloadIdx > clearAllIdx,
    "cache reloads must run after storage.clearAll so they observe the cleared store"
  );
});

test("CR-10: factory reset rehydrates the places store exactly once", () => {
  const source = read("src/services/dataReset.ts");
  const factoryStart = source.indexOf("export async function factoryResetAppData");
  const factory = source.slice(factoryStart);
  // After clear + cache invalidation, the in-memory places store must be
  // brought back in sync with the cleared database exactly once (not zero
  // times, and not scattered across the clear steps).
  const hydrateCalls = factory.match(/getState\(\)\.hydrate\(\)/g) ?? [];
  assert.equal(hydrateCalls.length, 1, "factory reset must rehydrate the places store exactly once");
  // The single rehydrate must come after the data clear.
  const hydrateIdx = factory.indexOf("getState().hydrate()");
  const clearIdx = factory.indexOf("await clearDurableAppDataInDatabase(true)");
  assert.ok(clearIdx !== -1 && hydrateIdx > clearIdx, "rehydration must run after the places data is cleared");
});
