const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("backup and restore choices no longer ask for a passphrase", () => {
  const screen = read("src/screens/ProfileScreen.tsx");
  assert.doesNotMatch(screen, /backupPassphrase|backup\.passphraseHint|backup\.passphrase"/);
  assert.match(screen, /createEncryptedPlacesBackup\(places, target\)/);
  assert.match(screen, /pickAndRestoreEncryptedPlacesBackup\(target\)/);
});

test("only the selected backup or restore destination shows a spinner", () => {
  const screen = read("src/screens/ProfileScreen.tsx");
  assert.match(screen, /setBackupActionTarget\(target\)/);
  assert.match(screen, /loading=\{backupBusy && backupActionTarget === "local"\}/);
  assert.match(screen, /loading=\{backupBusy && backupActionTarget === "googleDrive"\}/);
  assert.match(screen, /setBackupActionTarget\(undefined\)/);
});
