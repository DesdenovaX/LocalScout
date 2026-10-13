const test = require("node:test");
const assert = require("node:assert/strict");
const { functions } = require("./test-support.cjs");
test("backup encryption round trips with a passphrase on another device and authenticates failures", async () => {
  const { xchacha20poly1305 } = await import("@noble/ciphers/chacha.js");
  const utils = await import("@noble/ciphers/utils.js");
  const { pbkdf2Async } = await import("@noble/hashes/pbkdf2.js");
  const { sha256 } = await import("@noble/hashes/sha2.js");
  let deviceKey = "original-device";
  const api = functions(
    "src/services/backup.ts",
    [
      "ENCRYPTED_BACKUP_VERSION",
      "LOCAL_BACKUP_KDF_NAME",
      "LOCAL_FOLDER_BACKUP_KDF_NAME",
      "DRIVE_BACKUP_KDF_NAME",
      "LEGACY_BACKUP_KDF_NAME",
      "PASSPHRASE_BACKUP_KDF_NAME",
      "PASSPHRASE_KDF_ITERATIONS",
      "ENCRYPTION_ITERATIONS",
      "deriveBackupKey",
      "safeHexToBytes",
      "clampNumber",
      "MIN_BACKUP_PASSPHRASE_LENGTH",
      "assertBackupPassphraseStrength",
      "encryptBackupPayload",
      "decryptBackupPayload",
    ],
    {
      xchacha20poly1305,
      ...utils,
      // Noble validates object prototypes; VM fragments have a different realm.
      pbkdf2Async: (hash, password, salt, options) => pbkdf2Async(hash, password, salt, { ...options }),
      sha256,
      getBackupKeyMaterial: async () => deviceKey,
      downloadPrivateGoogleDriveRecoveryKey: async (fileId) => {
        assert.equal(fileId, "drive-key-file");
        return "cloud-key-material";
      },
      assertTextBudget: () => {},
      MAX_BACKUP_PAYLOAD_BYTES: 12 * 1024 * 1024,
    }
  );
  const payload = { app: "LocalScout", version: 2, exportedAt: "2026-09-08", places: [] };
  // A passphrase below the minimum is refused before any encryption work.
  await assert.rejects(api.encryptBackupPayload(payload, "short"), /BACKUP_PASSPHRASE_TOO_SHORT/);
  const portable = await api.encryptBackupPayload(payload, "a test-only recovery phrase");
  deviceKey = "different-device";
  assert.equal(JSON.stringify(await api.decryptBackupPayload(portable, "a test-only recovery phrase")), JSON.stringify(payload));
  await assert.rejects(api.decryptBackupPayload(portable, "wrong"), /DECRYPT_FAILED/);
  const local = await api.encryptBackupPayload(payload);
  assert.equal(JSON.stringify(await api.decryptBackupPayload(local)), JSON.stringify(payload));
  deviceKey = "third-device";
  await assert.rejects(api.decryptBackupPayload(local), /DECRYPT_FAILED/);
  const cloud = await api.encryptBackupPayload(payload, undefined, {
    fileId: "drive-key-file",
    keyMaterial: "cloud-key-material",
  });
  assert.equal(cloud.kdf.name, "SHA256-GOOGLE-DRIVE-KEY");
  assert.equal(cloud.kdf.keyFileId, "drive-key-file");
  deviceKey = "another-device";
  assert.equal(JSON.stringify(await api.decryptBackupPayload(cloud)), JSON.stringify(payload));
});
