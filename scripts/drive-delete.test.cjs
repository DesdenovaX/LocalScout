const assert = require("node:assert/strict");
const test = require("node:test");
const { functions } = require("./test-support.cjs");

const source = "src/services/googleDriveBackup.ts";

test("Drive cleanup deletes all LocalScout backups and recovery keys before disconnecting", async () => {
  const deletedUrls = [];
  const authCalls = [];
  const api = functions(source, ["deleteAllPrivateGoogleDriveBackupData"], {
    DRIVE_API_BASE: "https://www.googleapis.com/drive/v3",
    DRIVE_TIMEOUT_MS: 20_000,
    TOKEN_TIMEOUT_MS: 15_000,
    getGoogleDriveAccessToken: async () => "access-token",
    listBackupFiles: async () => [
      { id: "backup-a", name: "localscout-backup-a-manual.localscoutbackup" },
      { id: "other-file", name: "not-a-localscout-backup.txt" },
    ],
    listRecoveryKeyFileIds: async () => ["recovery-a", "recovery-b"],
    isBackupFileName: (name) => name.startsWith("localscout-backup-") && name.endsWith(".localscoutbackup"),
    withTimeout: async (work) => work(new AbortController().signal),
    driveFetch: async (url, token, init) => {
      assert.equal(token, "access-token");
      assert.equal(init.method, "DELETE");
      deletedUrls.push(url);
      return {};
    },
    withNativeTimeout: async (promise) => promise,
    GoogleSignin: {
      revokeAccess: async () => authCalls.push("revoke"),
      signOut: async () => authCalls.push("signOut"),
    },
    console: { error() {} },
  });

  const result = await api.deleteAllPrivateGoogleDriveBackupData();
  assert.equal(result.deletedFiles, 3);
  assert.equal(result.disconnected, true);
  assert.deepEqual(
    deletedUrls,
    ["backup-a", "recovery-a", "recovery-b"].map((id) => `https://www.googleapis.com/drive/v3/files/${id}`)
  );
  assert.deepEqual(authCalls, ["revoke", "signOut"]);
});

test("Drive cleanup reports a failed Google access revocation after deleting backup files", async () => {
  const authCalls = [];
  const api = functions(source, ["deleteAllPrivateGoogleDriveBackupData"], {
    DRIVE_API_BASE: "https://www.googleapis.com/drive/v3",
    DRIVE_TIMEOUT_MS: 20_000,
    TOKEN_TIMEOUT_MS: 15_000,
    getGoogleDriveAccessToken: async () => "access-token",
    listBackupFiles: async () => [],
    listRecoveryKeyFileIds: async () => [],
    isBackupFileName: () => false,
    withTimeout: async (work) => work(new AbortController().signal),
    driveFetch: async () => ({}),
    withNativeTimeout: async (promise) => promise,
    GoogleSignin: {
      revokeAccess: async () => {
        throw new Error("revoke failed");
      },
      signOut: async () => authCalls.push("signOut"),
    },
    console: { error() {} },
  });

  const result = await api.deleteAllPrivateGoogleDriveBackupData();
  assert.equal(result.deletedFiles, 0);
  assert.equal(result.disconnected, false);
  assert.deepEqual(authCalls, ["signOut"]);
});
