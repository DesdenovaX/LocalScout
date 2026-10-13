const assert = require("node:assert/strict");
const test = require("node:test");
const { functions } = require("./test-support.cjs");

const source = "src/services/googleDriveBackup.ts";

test("a Drive recovery key is created in the private app folder and reused", async () => {
  const keyMaterial = "a".repeat(64);
  let listed = [];
  let uploads = 0;
  const api = functions(source, ["getOrCreatePrivateGoogleDriveRecoveryKey"], {
    RECOVERY_KEY_FILE_NAME: "localscout-recovery-key-v1.json",
    DRIVE_API_BASE: "https://www.googleapis.com/drive/v3",
    DRIVE_TIMEOUT_MS: 20_000,
    getGoogleDriveAccessToken: async () => "access-token",
    withTimeout: (work) => work({}),
    driveFetch: async (url) => ({ url }),
    readBoundedResponse: async () => JSON.stringify({ files: listed }),
    randomBytes: () => new Uint8Array(32),
    bytesToHex: () => keyMaterial,
    uploadPrivateDriveJson: async (_token, name, contents, purpose) => {
      uploads += 1;
      assert.equal(name, "localscout-recovery-key-v1.json");
      assert.equal(purpose, "drive-recovery-key");
      assert.equal(JSON.parse(contents).keyMaterial, keyMaterial);
      return { id: "cloud-key-file" };
    },
    readPrivateGoogleDriveRecoveryKey: async (_token, fileId) => {
      assert.equal(fileId, "cloud-key-file");
      return keyMaterial;
    },
  });

  assert.deepEqual(JSON.parse(JSON.stringify(await api.getOrCreatePrivateGoogleDriveRecoveryKey(false))), {
    fileId: "cloud-key-file",
    keyMaterial,
  });
  listed = [{ id: "cloud-key-file" }];
  assert.deepEqual(JSON.parse(JSON.stringify(await api.getOrCreatePrivateGoogleDriveRecoveryKey(false))), {
    fileId: "cloud-key-file",
    keyMaterial,
  });
  assert.equal(uploads, 1);
});

test("Drive recovery keys are validated before decryption", async () => {
  let contents = JSON.stringify({ app: "LocalScout", type: "drive-recovery-key", version: 1, keyMaterial: "b".repeat(64) });
  const api = functions(source, ["readPrivateGoogleDriveRecoveryKey"], {
    DRIVE_API_BASE: "https://www.googleapis.com/drive/v3",
    DRIVE_TIMEOUT_MS: 20_000,
    withTimeout: (work) => work({}),
    driveFetch: async () => ({}),
    readBoundedResponse: async () => contents,
  });
  assert.equal(await api.readPrivateGoogleDriveRecoveryKey("token", "cloud-key-file"), "b".repeat(64));
  contents = JSON.stringify({ app: "LocalScout", type: "drive-recovery-key", version: 1, keyMaterial: "bad" });
  await assert.rejects(api.readPrivateGoogleDriveRecoveryKey("token", "cloud-key-file"), /GOOGLE_DRIVE_KEY_INVALID/);
});

test("Drive backup listing follows every page before retention cleanup", async () => {
  const urls = [];
  const api = functions(source, ["listBackupFiles"], {
    DRIVE_API_BASE: "https://www.googleapis.com/drive/v3",
    DRIVE_TIMEOUT_MS: 20_000,
    BACKUP_FILE_PREFIX: "localscout-backup-",
    LEGACY_BACKUP_FILE_NAME: "localscout-backup.localscoutbackup",
    withTimeout: (work) => work({}),
    driveFetch: async (url) => {
      urls.push(url);
      return { url };
    },
    readBoundedResponse: async (response) => JSON.stringify(
      response.url.includes("pageToken=")
        ? { files: [{ id: "last", name: "localscout-backup-last-manual.localscoutbackup" }] }
        : { files: Array.from({ length: 100 }, (_, i) => ({ id: String(i) })), nextPageToken: "page-two" }
    ),
  });
  assert.equal((await api.listBackupFiles("token")).length, 101);
  assert.equal(urls.length, 2);
  assert.match(urls[1], /pageToken=page-two/);
});

test("a retention failure does not turn a completed Drive upload into a failed backup", async () => {
  const api = functions(source, ["uploadPrivateGoogleDriveBackup"], {
    getGoogleDriveAccessToken: async () => "token",
    safeDriveTimestamp: () => "now",
    makeBackupFileName: () => "backup-file",
    uploadPrivateDriveJson: async () => ({ id: "uploaded-backup" }),
    pruneGoogleDriveBackups: async () => { throw new Error("temporary delete failure"); },
    console: { error() {} },
  });
  assert.equal((await api.uploadPrivateGoogleDriveBackup("encrypted backup")).cleanupWarning, true);
});
