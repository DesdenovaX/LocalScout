const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-03: legacy migration is one-time via a durable completion marker", () => {
  const source = read("src/services/placeDatabase.ts");
  const fn = source.slice(
    source.indexOf("export async function migrateLegacyPlacesToDatabase"),
    source.indexOf("export async function countPlacesInDatabase")
  );
  // Migration must consult a durable marker, not just "database is empty".
  assert.match(
    fn,
    /legacyPlacesMigrationCompleted\(\)/,
    "migration must check a durable completion marker"
  );
  // Every terminal path must record the marker (post-success, non-empty db,
  // and nothing-to-import), so hydration never re-reads legacy MMKV after
  // the source was evaluated once. The critical ordering: the write-success
  // path records the marker only AFTER replaceAllPlacesInDatabase.
  const markerWrites = fn.match(/markLegacyPlacesMigrationCompleted\(\)/g) ?? [];
  assert.ok(markerWrites.length >= 3, "every terminal path must record the marker");
  const replaceIdx = fn.indexOf("replaceAllPlacesInDatabase(legacyPlaces)");
  const lastMarkerIdx = fn.lastIndexOf("markLegacyPlacesMigrationCompleted()");
  assert.ok(
    lastMarkerIdx > replaceIdx,
    "the write-success marker must be recorded after the migration write"
  );
  // Hydration must not re-run migration once completed: the store must gate
  // the legacy read on the marker too.
  const store = read("src/store/placesStore.ts");
  const hydrateStart = store.indexOf("hydrate: async");
  const hydrate = store.slice(hydrateStart, store.indexOf("addPlace:", hydrateStart));
  assert.match(
    hydrate,
    /legacyPlacesMigrationCompleted\(\)/,
    "store hydration must gate legacy migration on the completion marker"
  );
});

test("CR-03: clearing places records that migration already ran", () => {
  const source = read("src/services/placeDatabase.ts");
  const fn = source.slice(
    source.indexOf("export async function replaceAllPlacesInDatabase"),
    source.indexOf("export async function searchPlacesInDatabase")
  );
  // The clear/replace-all path (used by reset and clear-all) must also mark
  // migration completed, so an empty database is not mistaken for a fresh
  // install that still needs legacy MMKV import.
  assert.match(
    fn,
    /markLegacyPlacesMigrationCompleted/,
    "replaceAllPlacesInDatabase must mark legacy migration completed"
  );
});
