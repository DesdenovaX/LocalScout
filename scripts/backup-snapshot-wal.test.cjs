const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "src/services/placeDatabase.ts"), "utf8");
const snapshot = source.slice(
  source.indexOf("export async function exportPlaceDatabaseSnapshot"),
  source.indexOf("export async function readPlacesFromDatabaseSnapshot")
);

test("the database snapshot is serialized as a self-contained image", () => {
  // A WAL image keeps the WAL flag in its header, so the deserialized copy
  // cannot read it back (SQLITE_CANTOPEN) — the snapshot must leave WAL first.
  const leaveWal = snapshot.indexOf('"PRAGMA journal_mode = DELETE;"');
  const serialize = snapshot.indexOf('db.serializeAsync("main")');
  assert.ok(leaveWal > -1, "the snapshot must leave WAL before serializing");
  assert.ok(serialize > leaveWal, "journal mode must change before serializing");
  // A "wal" journal mode check gates it, so a non-WAL database is untouched.
  assert.match(snapshot, /toLowerCase\(\) === "wal"/);
});

test("WAL is restored even when serialization fails", () => {
  // Scope the check to the finally block itself: the helpers defined after the
  // exporter (and their own returns) are not part of it.
  const start = snapshot.indexOf("} finally {");
  const finallyBlock = snapshot.slice(start, snapshot.indexOf("\n}\n", start));
  assert.match(finallyBlock, /"PRAGMA journal_mode = WAL;"/);
  assert.match(finallyBlock, /if \(restoringWal\)/);
  // The failure path must not swallow the error (no return in the finally).
  assert.doesNotMatch(finallyBlock, /return /);
});
