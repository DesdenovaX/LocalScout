const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("places store persists mutations through a serialized write queue with rollback", () => {
  const source = read("src/store/placesStore.ts");

  // The store must expose a serialized mutation queue that callers (backup,
  // restore, App startup) can await before snapshotting the database.
  assert.match(
    source,
    /awaitPendingPlaceWrites|flushPendingPlaceWrites/,
    "expected an exported awaitable flush for pending place writes"
  );

  // Failed writes must surface an error and reconcile the in-memory state from
  // SQLite by write generation (supersedes the older snapshot-rollback design;
  // see ui-review-regressions / f590260). Never restore a captured optimistic
  // snapshot over a newer mutation.
  const body = source.slice(source.indexOf("  addPlace: (draft) =>", source.indexOf("export const usePlacesStore")));
  const swallowed = body.match(/\.catch\(\(\) => undefined\)/g) ?? [];
  assert.equal(
    body.match(/\.catch\(\(\) => undefined\)/g)?.length ?? 0,
    0,
    `store mutations must not swallow database write failures (found ${swallowed.length})`
  );
  const queueBody = source.slice(source.indexOf("function enqueuePlaceWrite"), source.indexOf("export const usePlacesStore"));
  assert.match(
    queueBody,
    /generation === writeGeneration/,
    "expected generation-guarded reconciliation of failed writes from SQLite"
  );
  assert.match(
    source,
    /lastWriteError: error instanceof Error \? error.message : String\(error\)/,
    "expected write failures to surface through lastWriteError"
  );
});

test("backup serializes from one consistent snapshot without writing stale places back", () => {
  const source = read("src/services/backup.ts");

  // Backup must not write the caller-supplied (possibly stale) places array
  // back into SQLite.
  const createFn = source.slice(
    source.indexOf("export async function createEncryptedPlacesBackup"),
    source.indexOf("async function createDatabaseBackupPayload")
  );
  assert.doesNotMatch(
    createFn,
    /upsertPlacesInDatabase/,
    "createEncryptedPlacesBackup must not upsert the caller's places snapshot"
  );

  // The payload must be derived from a single database read after pending
  // writes settle.
  assert.match(
    source,
    /awaitPendingPlaceWrites\(\)/,
    "backup must await pending place writes before snapshotting"
  );

  // A backup payload must record whether photos were skipped so the UI can
  // warn about incomplete backups.
  assert.match(
    source,
    /skippedPhotos|omittedPhotos/,
    "expected photo-skip accounting on the backup payload"
  );
});

test("restore validates snapshots and commits durably or not at all", () => {
  const source = read("src/services/backup.ts");
  const pickAndRestore = source.slice(source.indexOf("export async function pickAndRestoreEncryptedPlacesBackup"));

  // A valid empty snapshot must still replace durable data (audit LS-02).
  assert.doesNotMatch(
    pickAndRestore,
    /hasDurableAppData/,
    "restore must not gate durable replacement on the snapshot being non-empty"
  );
  assert.match(
    pickAndRestore,
    /validSnapshot|isValidSnapshot/,
    "expected an explicit snapshot validity check"
  );

  // Places and durable data must commit together in ONE transaction (CR-01
  // supersedes the older LS-03 two-phase handoff): the restore coordinator
  // commits shopping/terms/app_json AND places through restorePlacesTransaction,
  // and the caller rehydrates from the committed database state.
  assert.match(
    pickAndRestore,
    /places, restoredDatabase: true/,
    "restore must report decoded places for store publication"
  );
  assert.match(
    pickAndRestore,
    /restorePlacesTransaction\(durableData, converted\)/,
    "durable data and places commit together in the restore transaction"
  );
  assert.doesNotMatch(
    pickAndRestore,
    /await replaceDurableAppDataInDatabase/,
    "restore must not run a durable-only commit before places are validated"
  );
});

test("translation caches reload after restore", () => {
  const source = read("src/services/termTranslations.ts");
  assert.match(
    source,
    /export (async )?function (reload|hydrate|invalidate)[A-Za-z]*Translation/i,
    "termTranslations must expose a reload hook for restore to call"
  );
  const shopping = read("src/services/shoppingItemTranslations.ts");
  assert.match(
    shopping,
    /export (async )?function (reload|hydrate|invalidate)[A-Za-z]*/i,
    "shoppingItemTranslations must expose a reload hook for restore to call"
  );
});
