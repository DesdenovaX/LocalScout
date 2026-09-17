const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("an unreadable database snapshot falls back to the entries payload", () => {
  const source = read("src/services/backup.ts");
  const backupFn = source.slice(
    source.indexOf("export async function createEncryptedPlacesBackup"),
    source.indexOf("async function createDatabaseBackupPayload")
  );
  assert.match(backupFn, /createDatabaseBackupPayload\(\)\.catch\(/, "the snapshot failure must be caught");
  assert.match(backupFn, /return createPortableEntriesPayload\(\)/, "the backup must still be produced");
  // The fallback must be a payload the importer already accepts.
  const portable = source.slice(
    source.indexOf("async function createPortableEntriesPayload"),
    source.indexOf("export async function createEncryptedPlacesBackup")
  );
  assert.match(portable, /type: "private-cloud-backup"/);
  assert.match(portable, /loadAllPlacesFromDatabase\(\)/);
});

test("optional snapshot steps cannot fail a backup on their own", () => {
  const source = read("src/services/placeDatabase.ts");
  const snapshot = source.slice(
    source.indexOf("export async function exportPlaceDatabaseSnapshot"),
    source.indexOf("export async function readPlacesFromDatabaseSnapshot")
  );
  assert.match(snapshot, /"PRAGMA wal_checkpoint\(PASSIVE\);"\)\.catch/, "checkpointing is best-effort");
  assert.match(snapshot, /readDeclaredDatabaseBytes\(db\)\.catch/, "the size probe is best-effort");
  // The exact byte check after serializing must remain a hard limit.
  assert.match(snapshot, /bytes\.byteLength > maxBytes\) throw new Error\("BACKUP_TOO_LARGE"\)/);
  // A probe that returns no rows is unknown, not oversized.
  const probe = source.slice(
    source.indexOf("async function readDeclaredDatabaseBytes"),
    source.indexOf("export async function readPlacesFromDatabaseSnapshot")
  );
  assert.match(probe, /if \(!count\?\.page_count \|\| !size\?\.page_size\) \{\s*return undefined;/);
});

test("an entries-only backup tells the user instead of hiding the difference", () => {
  const screen = read("src/screens/ProfileScreen.tsx");
  assert.match(screen, /getLastBackupWasEntriesOnly\(\)/);
  const service = read("src/services/backup.ts");
  assert.match(service, /export function getLastBackupWasEntriesOnly\(\)/);
  for (const lang of ["en", "ar"]) {
    const dict = require(`../src/i18n/translations/${lang}.json`);
    assert.ok(dict["backup.entriesOnly"] && dict["backup.entriesOnly"].length > 0, `${lang} needs backup.entriesOnly`);
  }
});
