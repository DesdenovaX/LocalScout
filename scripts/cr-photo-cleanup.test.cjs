const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-29: photo files are cleaned up when references disappear", () => {
  const photos = read("src/services/photos.ts");

  // A reference-aware delete helper must exist: deleting a place (or
  // abandoning a draft) must remove photo files that no saved place still
  // references — while shared references stay intact.
  assert.match(
    photos,
    /deletePhotoFileIfUnreferenced|deleteUnreferencedPhoto/,
    "photos service must expose a reference-aware delete helper"
  );

  // placeDatabase's delete-place path must use it (not just drop the row).
  const placeDb = read("src/services/placeDatabase.ts");
  const delFn = placeDb.slice(
    placeDb.indexOf("export async function deletePlaceFromDatabase"),
    placeDb.indexOf("export async function loadNearbyPlacesFromDatabase") !== -1
      ? placeDb.indexOf("export async function loadNearbyPlacesFromDatabase")
      : placeDb.length
  );
  assert.match(
    delFn,
    /deletePhotoFileIfUnreferenced|deleteUnreferencedPhoto/,
    "place deletion must clean up unreferenced photo files"
  );

  // Replace-all (restore/import path) must sweep orphans after commit.
  const replaceFn = placeDb.slice(
    placeDb.indexOf("export async function replaceAllPlacesInDatabase"),
    placeDb.indexOf("export async function clearAllPlacesFromDatabase")
  );
  assert.match(
    replaceFn,
    /sweepUnreferencedPhotos|cleanupOrphanPhotos/,
    "replace-all must sweep unreferenced photos after commit"
  );
});
