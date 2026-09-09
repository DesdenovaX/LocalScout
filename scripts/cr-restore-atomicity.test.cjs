const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-01: restore commits all durable data through one coordinator transaction", () => {
  const source = read("src/services/backup.ts");
  const fn = source.slice(
    source.indexOf("export async function pickAndRestoreEncryptedPlacesBackup"),
    source.indexOf("export async function sharePlacesWithUsers")
  );

  // Full payload validation/conversion must happen BEFORE the durable commit.
  const prepareIdx = fn.indexOf("databaseBackupToLocalScoutBackup(payload)");
  const commitIdx = fn.indexOf("restorePlacesTransaction(");
  assert.ok(
    prepareIdx !== -1 && commitIdx !== -1 && prepareIdx < commitIdx,
    "payload validation/conversion must precede the durable commit"
  );

  // All durable tables (shopping/terms/app_json + places) commit in ONE
  // restore-owned transaction.
  const restoreTxIdx = fn.indexOf("restorePlacesTransaction(durableData, converted)");
  assert.ok(restoreTxIdx !== -1, "restore must commit through restorePlacesTransaction");
  assert.doesNotMatch(
    fn,
    /replaceDurableAppDataInDatabase/,
    "restore must not run the separate durable-only commit anymore"
  );

  assert.match(fn, /runDataMaintenance/, "restore must reserve the mutation barrier");
  assert.match(fn, /importBackupPlaces/, "conversion and commit must use scoped photo ownership");
  // Behavioral rollback and concurrent-worker tests live in remediation-restore.test.cjs.

});

test("CR-01: restore rejects place arrays containing invalid entries before mutation", () => {
  const source = read("src/services/backup.ts");
  const fn = source.slice(
    source.indexOf("function isValidBackupPlace"),
    source.indexOf("function assertBackupSize")
  );
  assert.match(
    fn,
    /places\.every\(isValidBackupPlace\)/,
    "validateLocalScoutBackup must validate every place element"
  );
  assert.match(
    fn,
    /typeof value\.id === "string"/,
    "element validation must check identity fields"
  );
});

test("CR-01: appDatabase restore transaction writes shopping and places together", () => {
  const source = read("src/services/appDatabase.ts");
  const fn = source.slice(
    source.indexOf("export async function restorePlacesTransaction"),
    source.indexOf("export async function replaceDurableAppDataInDatabase")
  );
  assert.match(fn, /withExclusiveTransactionAsync/, "single exclusive transaction");
  assert.match(fn, /DELETE FROM shopping_items/, "shopping items replaced in-transaction");
  assert.match(fn, /DELETE FROM places/, "places replaced in the same transaction");
  assert.match(fn, /writePlace\(/, "places written through the shared writer");
});
