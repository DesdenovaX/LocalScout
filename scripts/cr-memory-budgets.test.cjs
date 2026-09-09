const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-08: base64 decode allocates typed arrays directly, not number arrays", () => {
  const source = read("src/services/backup.ts");
  const fn = source.slice(
    source.indexOf("function base64ToBytes"),
    source.indexOf("function isSafeBase64") !== -1 ? source.indexOf("function isSafeBase64") : source.length
  );
  // The decoder must allocate the typed array up front; building a JS
  // number[] first roughly doubles peak memory for large payloads.
  assert.match(
    fn,
    /new Uint8Array\(/,
    "decoder must allocate a Uint8Array directly"
  );
  assert.doesNotMatch(
    fn,
    /bytes: number\[\] = \[\]|const bytes: number\[\]/,
    "decoder must not build an intermediate number[]"
  );
});

test("CR-08: photo conversion concurrency is bounded", () => {
  const source = read("src/services/backup.ts");
  // A bounded-concurrency mapper must exist and the backup payload's photo
  // conversion must use it (previously Promise.all over ALL places at once,
  // including native image decode).
  assert.match(
    source,
    /mapWithBoundedConcurrency|mapWithLimit/,
    "a bounded-concurrency mapper must exist"
  );
  const payloadFn = source.slice(
    source.indexOf("async function createDatabaseBackupPayload"),
    source.indexOf("export async function pickAndReadEncryptedPlacesBackup")
  );
  assert.match(
    payloadFn,
    /mapWithBoundedConcurrency\(|mapWithLimit\(/,
    "the backup payload conversion must use bounded concurrency"
  );
  assert.doesNotMatch(
    payloadFn,
    /Promise\.all\(places\.map/,
    "the backup payload must not convert all places concurrently"
  );
});

test("CR-08: aggregate photo budget bounds import payloads", () => {
  const source = read("src/services/backup.ts");
  // Beyond per-photo caps, the import path must enforce an aggregate
  // decoded-photo budget so many small photos cannot exhaust memory.
  assert.match(
    source,
    /MAX_AGGREGATE_PHOTO_BYTES|MAX_TOTAL_PHOTO_BYTES/,
    "an aggregate photo byte budget must exist"
  );
  // Local backup file reads must check size BEFORE reading the file into a
  // string (File.size), not only after.
  const readLatest = source.slice(
    source.indexOf("async function readLatestLocalBackupFile"),
    source.indexOf("async function ensureLocalBackupDirectory")
  );
  assert.match(
    readLatest,
    /\.size/,
    "the local backup read must consult the file's size before reading"
  );
});
