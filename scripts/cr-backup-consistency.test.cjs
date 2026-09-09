const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-07: backup derives places from the serialized snapshot, not a second live read", () => {
  const source = read("src/services/backup.ts");
  const fn = source.slice(
    source.indexOf("async function createDatabaseBackupPayload"),
    source.indexOf("export async function pickAndRestoreEncryptedPlacesBackup")
  );
  // The portable places array must be derived from the SAME serialized
  // snapshot bytes that go into the backup — a second live read can observe
  // a different database generation.
  assert.match(
    fn,
    /readPlacesFromDatabaseSnapshot\(snapshot\)/,
    "places must be read from the serialized snapshot bytes (single generation)"
  );
  assert.doesNotMatch(fn, /loadAllPlacesFromDatabase\(\)/, "payload must not perform a second live database read after serializing");
  // Order: snapshot is exported once, then both representations derive from it.
  const serializeIdx = fn.indexOf("exportPlaceDatabaseSnapshot(");
  const readIdx = fn.indexOf("readPlacesFromDatabaseSnapshot(snapshot)");
  assert.ok(serializeIdx !== -1 && readIdx > serializeIdx, "snapshot export must precede the derived read");
});
