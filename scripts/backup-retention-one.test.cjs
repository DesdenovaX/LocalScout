const test = require("node:test");
const assert = require("node:assert/strict");
const { functions } = require("./test-support.cjs");
const policy = functions("src/services/backupFilePolicy.ts", ["BACKUP_FILE_PREFIX", "BACKUP_EXTENSION", "LEGACY_BACKUP_FILE_NAME", "makeBackupFileName", "isBackupFileName", "getBackupFileKind"]);

test("Drive replaces one backup per kind only after the new upload has been confirmed", async () => {
  let generation = 0, failUpload = false;
  const files = [{ id: "key", name: "localscout-recovery-key-v1.json" }];
  const actions = [];
  const api = functions("src/services/googleDriveBackup.ts", ["uploadPrivateGoogleDriveBackup", "pruneGoogleDriveBackups"], {
    ...policy, DRIVE_API_BASE: "https://drive.test", DRIVE_TIMEOUT_MS: 1000, console,
    getGoogleDriveAccessToken: async () => "token", safeDriveTimestamp: () => `2026-10-${String(++generation).padStart(2, "0")}`,
    uploadPrivateDriveJson: async (_token, name) => {
      if (failUpload) throw Error("upload failed");
      const file = { id: `file-${generation}`, name };
      files.push(file); actions.push(`saved:${file.id}`); return file;
    },
    listBackupFiles: async () => [...files].sort((a, b) => b.name.localeCompare(a.name)),
    withTimeout: (operation) => operation(),
    driveFetch: async (url, _token, options) => {
      assert.equal(options.method, "DELETE");
      const id = url.substring(url.lastIndexOf("/") + 1);
      actions.push(`deleted:${id}`); files.splice(files.findIndex((file) => file.id === id), 1);
    },
  });
  for (const kind of ["manual", "automatic"]) for (let index = 0; index < 3; index++) {
    await api.uploadPrivateGoogleDriveBackup("encrypted", { kind, retention: 4 });
    assert.ok(files.some((file) => file.id === "key"));
    assert.equal(files.filter((file) => policy.isBackupFileName(file.name) && policy.getBackupFileKind(file.name) === kind).length, 1);
  }
  assert.equal(files.length, 3);
  assert.deepEqual(actions.slice(0, 3), ["saved:file-1", "saved:file-2", "deleted:file-1"]);
  const before = JSON.stringify(files);
  failUpload = true;
  await assert.rejects(api.uploadPrivateGoogleDriveBackup("encrypted", { kind: "automatic" }), /upload failed/);
  assert.equal(JSON.stringify(files), before);
});

test("existing automatic settings with retention four normalize to one and preserve enabled destinations", () => {
  const stored = new Map([["auto_backup_settings_v1", JSON.stringify({ localEnabled: true, googleDriveEnabled: true, frequency: "weekly", retention: 4 })]]);
  const api = functions("src/services/autoBackup.ts", ["SETTINGS_KEY", "DEFAULT_SETTINGS", "parseStoredJson", "getAutoBackupSettings", "saveAutoBackupSettings"], {
    storage: { getString: (key) => stored.get(key), set: (key, value) => stored.set(key, value) },
  });
  const settings = api.getAutoBackupSettings();
  assert.equal(settings.retention, 1);
  assert.equal(settings.localEnabled, true);
  assert.equal(settings.googleDriveEnabled, true);
  assert.equal(settings.frequency, "weekly");
  api.saveAutoBackupSettings(settings);
  assert.equal(JSON.parse(stored.get("auto_backup_settings_v1")).retention, 1);
});
