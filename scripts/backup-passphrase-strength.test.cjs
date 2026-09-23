const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { functions } = require("./test-support.cjs");

const BACKUP_SOURCE = fs.readFileSync("src/services/backup.ts", "utf8");
const PROFILE_SOURCE = fs.readFileSync("src/screens/ProfileScreen.tsx", "utf8");
const { MIN_BACKUP_PASSPHRASE_LENGTH, assertBackupPassphraseStrength } = functions("src/services/backup.ts", [
  "MIN_BACKUP_PASSPHRASE_LENGTH",
  "assertBackupPassphraseStrength",
]);

function bodyOf(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `missing declaration: ${marker}`);
  const next = source.indexOf("\nexport ", start + marker.length);
  const end = source.indexOf("\nasync function ", start + marker.length);
  const stop = [next, end].filter((value) => value > 0).sort((a, b) => a - b)[0] ?? source.length;
  return source.slice(start, stop);
}

test("the backup passphrase minimum is 12 characters", () => {
  assert.equal(MIN_BACKUP_PASSPHRASE_LENGTH, 12);
});

test("short passphrases are refused with a translatable error code", () => {
  for (const passphrase of ["a", "abc123", "short-pass1", "a".repeat(11)]) {
    assert.throws(
      () => assertBackupPassphraseStrength(passphrase),
      /BACKUP_PASSPHRASE_TOO_SHORT/,
      `${JSON.stringify(passphrase)} must be refused`
    );
  }
});

test("a passphrase at the minimum and longer is accepted", () => {
  assert.doesNotThrow(() => assertBackupPassphraseStrength("a".repeat(12)));
  assert.doesNotThrow(() => assertBackupPassphraseStrength("a-long-enough-passphrase"));
});

test("an absent passphrase keeps the device-key backup path working", () => {
  // Empty means "use the device key", which must never be blocked by the
  // strength guard, or backups on this device would start failing.
  assert.doesNotThrow(() => assertBackupPassphraseStrength(undefined));
  assert.doesNotThrow(() => assertBackupPassphraseStrength(""));
});

test("the guard measures the trimmed passphrase, not surrounding whitespace", () => {
  assert.throws(() => assertBackupPassphraseStrength("           "), /BACKUP_PASSPHRASE_TOO_SHORT/);
  assert.throws(() => assertBackupPassphraseStrength("  ten-chars  "), /BACKUP_PASSPHRASE_TOO_SHORT/);
  assert.doesNotThrow(() => assertBackupPassphraseStrength("  twelve-chars  "));
});

test("both encryption paths enforce the guard and the restore path does not", () => {
  assert.match(bodyOf(BACKUP_SOURCE, "export async function createEncryptedPlacesBackup"), /assertBackupPassphraseStrength\(options\.passphrase\)/);
  assert.match(bodyOf(BACKUP_SOURCE, "async function encryptBackupPayload"), /assertBackupPassphraseStrength\(passphrase\)/);
  // Backups made before the minimum existed must stay restorable.
  assert.doesNotMatch(bodyOf(BACKUP_SOURCE, "async function decryptBackupPayload"), /assertBackupPassphraseStrength/);
});

test("the refusal is surfaced to the user in both languages", () => {
  for (const locale of ["en", "ar"]) {
    const translations = JSON.parse(fs.readFileSync(`src/i18n/translations/${locale}.json`, "utf8"));
    assert.equal(typeof translations["backup.passphraseTooShort"], "string");
    assert.ok(translations["backup.passphraseTooShort"].length > 0, `${locale} must translate the refusal`);
    // The passphrase hint must advertise the requirement it enforces.
    assert.match(translations["backup.passphraseHint"], /12/);
  }
  assert.match(PROFILE_SOURCE, /BACKUP_PASSPHRASE_TOO_SHORT/);
  assert.match(PROFILE_SOURCE, /t\("backup\.passphraseTooShort"\)/);
});
