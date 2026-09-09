const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { functions, evaluate, deferred, tick } = require("./test-support.cjs");
function fixture({ invalid = false, fail = false } = {}) {
  const files = new Set(["file:///docs/places/existing.jpg"]);
  class File {
    constructor(uri) {
      this.uri = uri;
    }
    get exists() {
      return files.has(this.uri);
    }
    delete() {
      files.delete(this.uri);
    }
  }
  class Directory {
    constructor() {
      this.uri = "file:///docs/places";
    }
  }
  const photo = functions(
    "src/services/photos.ts",
    ["photoLeases", "retainPhoto", "releasePhotos", "isLeasedPhoto", "isPlacePhotoUri", "deletePhotoFileIfUnreferenced", "withPhotoImport"],
    { File, Directory, Paths: { document: "file:///docs" } }
  );
  const maintenance = evaluate(fs.readFileSync("src/services/dataMaintenance.ts", "utf8"));
  const committing = deferred();
  const entered = deferred();
  let commits = 0;
  const place = { id: "new", location: { latitude: 1, longitude: 2 }, photos: [], menuPhotos: [] };
  const api = functions(
    "src/services/backup.ts",
    [
      "PHOTO_CONCURRENCY",
      "mapWithBoundedConcurrency",
      "isRecord",
      "isValidBackupPlace",
      "countBackupPlacePhotoBytes",
      "assertPhotoBudget",
      "importBackupPlaces",
      "pickAndRestoreEncryptedPlacesBackup",
    ],
    {
      ...maintenance,
      ...photo,
      MAX_AGGREGATE_PHOTO_BYTES: 1000,
      awaitPendingPlaceWrites: async () => {},
      loadAllPlacesFromDatabase: async () => [],
      readBackupSource: async () => ({ contents: "synthetic" }),
      parseBackupPayload: async () => ({ places: invalid ? [null] : [place], database: { base64: "" } }),
      isDatabaseBackupPayload: () => true,
      base64ToBytes: () => new Uint8Array(),
      readDurableAppDataFromDatabaseSnapshot: async () => ({ validSnapshot: true }),
      databaseBackupToLocalScoutBackup: async (x) => x,
      backupPlaceToPlace: async (p, options) => {
        options.trackPhoto("file:///docs/places/import.jpg");
        files.add("file:///docs/places/import.jpg");
        return p;
      },
      restorePlacesTransaction: async () => {
        commits++;
        entered.resolve();
        await committing.promise;
        if (fail) throw Error("transaction failed");
      },
      cleanupUnreferencedPlacePhotos: async () => {
        throw Error("cleanup failed after commit");
      },
    }
  );
  return { api, maintenance, committing, entered, files, getCommits: () => commits };
}
test("restore holds the mutation barrier through commit and preserves committed photos even if cleanup fails", async () => {
  const f = fixture();
  const restore = f.api.pickAndRestoreEncryptedPlacesBackup("local");
  await f.entered.promise;
  assert.throws(f.maintenance.assertDataWritable, /MAINTENANCE/);
  assert.equal(f.getCommits(), 1);
  f.committing.resolve();
  const result = await restore;
  assert.equal(result.restoredDatabase, true);
  assert.equal(f.files.has("file:///docs/places/import.jpg"), true);
  assert.doesNotThrow(f.maintenance.assertDataWritable);
});
test("failed restore transaction removes imported files and leaves previous data/photos alone", async () => {
  const f = fixture({ fail: true });
  const restore = f.api.pickAndRestoreEncryptedPlacesBackup("local");
  const failure = assert.rejects(restore, /transaction failed/);
  await tick();
  f.committing.resolve();
  await failure;
  assert.equal(f.files.has("file:///docs/places/import.jpg"), false);
  assert.equal(f.files.has("file:///docs/places/existing.jpg"), true);
  assert.doesNotThrow(f.maintenance.assertDataWritable);
});
test("malformed place is rejected before photo creation or commit", async () => {
  const f = fixture({ invalid: true });
  await assert.rejects(f.api.pickAndRestoreEncryptedPlacesBackup("local"), /UNSUPPORTED/);
  assert.equal(f.getCommits(), 0);
  assert.equal(f.files.size, 1);
});
