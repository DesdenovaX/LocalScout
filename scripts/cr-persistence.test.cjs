const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-09: deserialized snapshot database handles are closed in a finally block", () => {
  const source = read("src/services/appDatabase.ts");
  const fn = source.slice(
    source.indexOf("export async function readDurableAppDataFromDatabaseSnapshot"),
    source.indexOf("export async function replaceDurableAppDataInDatabase")
  );
  // The temporary snapshot handle must be closed on success AND failure.
  assert.match(
    fn,
    /closeAsync\(\)/,
    "snapshot reader must close the deserialized database handle"
  );
  const tryStart = fn.indexOf("try {");
  const finallyIdx = fn.indexOf("} finally {");
  assert.ok(tryStart !== -1, "snapshot reader must wrap reads in try");
  assert.ok(finallyIdx !== -1, "snapshot reader must have a finally block");
  // Every read must be inside the try (deserialize itself may safely precede
  // it: if it throws there is no handle to close).
  const firstRead = fn.indexOf("sqlite_master");
  assert.ok(
    firstRead > tryStart && firstRead < finallyIdx,
    "snapshot reads must happen inside the try block"
  );
  const finallyBlock = fn.slice(finallyIdx, fn.indexOf("}", fn.indexOf("closeAsync") + 1));
  assert.match(
    finallyBlock,
    /closeAsync\(\)/,
    "closeAsync must live in the finally block"
  );
});

test("CR-02: required-table reads propagate failures instead of returning empty", () => {
  const source = read("src/services/appDatabase.ts");
  const fn = source.slice(
    source.indexOf("export async function readDurableAppDataFromDatabaseSnapshot"),
    source.indexOf("export async function replaceDurableAppDataInDatabase")
  );
  // Required data queries must NOT use safeGetAllAsync (which converts SQL
  // errors into empty results). Only genuinely optional reads may stay safe.
  const requiredQueryCount = (fn.match(/await safeGetAllAsync</g) ?? []).length;
  assert.equal(
    requiredQueryCount,
    0,
    "snapshot reader must not use safeGetAllAsync for required tables; malformed snapshots must fail loudly"
  );
  // Required columns must be verified, not just table names.
  assert.match(
    fn,
    /PRAGMA table_info/,
    "snapshot reader must validate required columns via PRAGMA table_info"
  );
});

test("CR-02: placeDatabase snapshot reader also closes its handle", () => {
  const source = read("src/services/placeDatabase.ts");
  const fn = source.slice(
    source.indexOf("export async function readPlacesFromDatabaseSnapshot"),
    source.indexOf("export function prepareDraftForDatabase")
  );
  assert.match(
    fn,
    /closeAsync\(\)/,
    "place snapshot reader must close its deserialized handle"
  );
});
