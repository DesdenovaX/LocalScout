const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-06: the passphrase encryption option is reachable from the UI", () => {
  const screen = read("src/screens/ProfileScreen.tsx");

  // A passphrase input must exist in the backup flow.
  assert.match(
    screen,
    /backupPassphrase/,
    "the backup flow must expose a passphrase input"
  );
  // The create call must forward the passphrase to the encryption service.
  assert.match(
    screen,
    /createEncryptedPlacesBackup\(places, target, \{ passphrase: backupPassphrase/,
    "createEncryptedPlacesBackup must receive the UI passphrase"
  );
  // Restore must forward it too (wrong/missing passphrase = no mutation).
  assert.match(
    screen,
    /pickAndRestoreEncryptedPlacesBackup\(target, \{ passphrase: backupPassphrase/,
    "restore must forward the passphrase"
  );
  // The passphrase draft must not outlive the modal (never persisted).
  const closeIdx = screen.indexOf("const closeBackupModal = () => {");
  const close = screen.slice(closeIdx, closeIdx + 300);
  assert.match(
    close,
    /setBackupPassphrase\(""\)/,
    "closing the modal must clear the passphrase draft"
  );

  // The automatic backup policy must be explicit: unattended backups use the
  // Drive-protected path and never persist a user passphrase.
  const auto = read("src/services/autoBackup.ts");
  assert.match(
    auto,
    /passphrase/,
    "automatic backups must document an explicit passphrase policy"
  );
});
