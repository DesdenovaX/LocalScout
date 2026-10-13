const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { evaluate, functions } = require("./test-support.cjs");

const folder = "Downloads/LocalScout";
const uriFor = (name) => `content://media/downloads/${name}`;
const policy = functions("src/services/backupFilePolicy.ts", ["BACKUP_RETENTION", "BACKUP_FILE_PREFIX", "BACKUP_EXTENSION", "LEGACY_BACKUP_FILE_NAME", "makeBackupFileName", "isBackupFileName", "getBackupFileKind", "backupsToPrune"]);
let utils, cipher, sha256;
test.before(async () => {
  utils = await import("@noble/ciphers/utils.js");
  ({ xchacha20poly1305: cipher } = await import("@noble/ciphers/chacha.js"));
  ({ sha256 } = await import("@noble/hashes/sha2.js"));
});

function fixture(androidVersion = 36) {
  const files = new Map();
  let preferences = new Map(), id = 0, pickerCount = 0, failWrite = false, failDelete = false;
  let owned = new Set();
  let folderAccess = false, restoreAccessCount = 0, restoreAccessAllowed = true;
  const storage = { getString: (key) => preferences.get(key), set: (key, value) => preferences.set(key, value) };
  const native = {
    listFiles: async () => {
      if (androidVersion < 29 && !folderAccess) throw Error("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED");
      return [...files.entries()].filter(([uri]) => folderAccess || owned.has(uri)).map(([uri, text]) => ({ uri, name: uri.substring(uri.lastIndexOf("/") + 1), size: Buffer.byteLength(text) }));
    },
    writeFile: async (name, text) => { if (failWrite) throw Error("disk full"); const uri = uriFor(name); if (files.has(uri)) throw Error("collision"); files.set(uri, text); owned.add(uri); return uri; },
    readFile: async (uri, limit) => { if (!folderAccess && !owned.has(uri)) throw Error("no access"); if (Buffer.byteLength(files.get(uri)) > limit) throw Error("BACKUP_IMPORT_TOO_LARGE"); return files.get(uri); },
    deleteFile: async (uri) => { if (failDelete) throw Error("delete failed"); files.delete(uri); owned.delete(uri); },
    requestRestoreAccess: async () => { restoreAccessCount++; if (folderAccess) return; pickerCount++; if (!restoreAccessAllowed) throw Error("LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED"); folderAccess = true; },
  };
  const load = () => evaluate(fs.readFileSync("src/services/localBackupStorage.ts", "utf8"), { require: (name) => {
    if (name === "react-native") return { NativeModules: { LocalScoutBackupStorage: native }, Platform: { OS: "android", Version: androidVersion } };
    if (name === "@noble/ciphers/utils.js") return utils;
    if (name === "uuid") return { v4: () => `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}` };
    if (name === "./backupLimits") return { MAX_BACKUP_BYTES: 1024 * 1024 };
    if (name === "./backupFilePolicy") return policy;
    throw Error(`Unexpected module ${name}`);
  } });
  return { files, storage, load, own(name) { owned.add(uriFor(name)); }, get pickerCount() { return pickerCount; }, get restoreAccessCount() { return restoreAccessCount; }, set restoreAccessAllowed(value) { restoreAccessAllowed = value; }, uninstall() { preferences = new Map(); owned = new Set(); folderAccess = false; }, set failWrite(value) { failWrite = value; }, set failDelete(value) { failDelete = value; } };
}

function cryptoApi(api, deviceKey = "previous-installation-secret") {
  return functions("src/services/backup.ts", ["ENCRYPTED_BACKUP_VERSION", "LOCAL_BACKUP_KDF_NAME", "LOCAL_FOLDER_BACKUP_KDF_NAME", "DRIVE_BACKUP_KDF_NAME", "LEGACY_BACKUP_KDF_NAME", "PASSPHRASE_BACKUP_KDF_NAME", "PASSPHRASE_KDF_ITERATIONS", "ENCRYPTION_ITERATIONS", "MIN_BACKUP_PASSPHRASE_LENGTH", "assertBackupPassphraseStrength", "safeHexToBytes", "clampNumber", "deriveBackupKey", "encryptBackupPayload", "decryptBackupPayload"], {
    ...utils, xchacha20poly1305: cipher, sha256, getBackupKeyMaterial: async () => { if (!deviceKey) throw Error("device key deleted"); return deviceKey; },
    readLocalFolderRecoveryKey: api.readLocalFolderRecoveryKey, assertTextBudget: () => {}, MAX_BACKUP_PAYLOAD_BYTES: 1024 * 1024,
  });
}
const payload = { app: "LocalScout", version: 2, exportedAt: "2026-10-01T13:00:00Z", places: [{ id: "survival-place", personalNote: "Private note preserved" }] };

test("local files and folder recovery restore after uninstall removes preferences, permissions and device key", async () => {
  const f = fixture();
  let api = f.load();
  await api.ensureLocalBackupFolder(true);
  const key = await api.getOrCreateLocalFolderRecoveryKey(folder);
  const envelope = await cryptoApi(api).encryptBackupPayload(payload, undefined, undefined, key);
  assert.equal(envelope.kdf.name, "SHA256-LOCAL-FOLDER-KEY");
  const name = policy.makeBackupFileName("2026-10-01T13-00-00Z", "manual");
  await api.writeLocalFolderFile(folder, name, JSON.stringify(envelope));
  f.uninstall();
  api = f.load();
  await api.ensureLocalBackupFolder(false);
  assert.equal(await api.readLatestLocalFolderBackup(folder), undefined);
  await api.requestLocalBackupRestoreAccess();
  const recovered = JSON.parse(await api.readLatestLocalFolderBackup(folder));
  assert.equal(JSON.stringify(await cryptoApi(api, "").decryptBackupPayload(recovered)), JSON.stringify(payload));
  assert.equal(f.files.size, 2);
  assert.equal(f.pickerCount, 1);
  await api.requestLocalBackupRestoreAccess();
  assert.equal(f.pickerCount, 1, "a persisted folder grant must not prompt again");
  assert.equal(f.restoreAccessCount, 2);
});

test("missing or malformed recovery keys fail restore without creating replacement keys", async () => {
  const f = fixture(), api = f.load();
  await api.ensureLocalBackupFolder(true);
  const key = await api.getOrCreateLocalFolderRecoveryKey(folder);
  const envelope = await cryptoApi(api).encryptBackupPayload(payload, undefined, undefined, key);
  const uri = uriFor(`localscout-recovery-key-${key.fileId}.json`);
  f.files.delete(uri);
  await assert.rejects(cryptoApi(api, "").decryptBackupPayload(envelope), /LOCAL_BACKUP_KEY_MISSING/);
  assert.equal(f.files.size, 0);
  f.files.set(uri, "not a key");
  await assert.rejects(api.getOrCreateLocalFolderRecoveryKey(folder), /LOCAL_BACKUP_KEY_INVALID/);
  assert.equal(f.files.size, 1);
});

test("manual and background backup setup never open a file or folder picker on modern Android", async () => {
  const f = fixture(), api = f.load();
  await api.ensureLocalBackupFolder(false);
  await api.ensureLocalBackupFolder(true);
  await api.getOrCreateLocalFolderRecoveryKey(folder);
  await api.getOrCreateLocalFolderRecoveryKey(folder);
  f.uninstall();
  await api.ensureLocalBackupFolder(true);
  assert.equal(f.pickerCount, 0);
});

test("write failure removes only the partial file; retention preserves other kinds, key and unrelated files", async () => {
  const f = fixture(), api = f.load();
  await api.ensureLocalBackupFolder(true);
  await api.getOrCreateLocalFolderRecoveryKey(folder);
  for (const kind of ["manual", "automatic"]) {
    for (let day = 1; day <= 5; day++) await api.writeLocalFolderFile(folder, policy.makeBackupFileName(`2026-09-0${day}`, kind), `backup-${day}`);
  }
  f.files.set(uriFor("family-photo.jpg"), "other file");
  const before = [...f.files.keys()];
  f.failWrite = true;
  await assert.rejects(api.writeLocalFolderFile(folder, policy.makeBackupFileName("2026-10-01", "manual"), "new backup"), /disk full/);
  assert.deepEqual([...f.files.keys()], before);
  f.failWrite = false;
  assert.equal(await api.pruneLocalFolderBackups(folder, "automatic", 4), false);
  assert.equal([...f.files.keys()].filter((uri) => uri.endsWith("-automatic.localscoutbackup")).length, 4);
  assert.equal([...f.files.keys()].filter((uri) => uri.endsWith("-manual.localscoutbackup")).length, 5);
  assert.ok(f.files.has(uriFor("family-photo.jpg")));
  assert.ok([...f.files.keys()].some((uri) => uri.includes("localscout-recovery-key-")));
  f.failDelete = true;
  assert.equal(await api.pruneLocalFolderBackups(folder, "manual", 1), true);
});

test("legacy app-private backups are re-encrypted for folder recovery and originals remain intact", async () => {
  const f = fixture(), api = f.load(), crypto = cryptoApi(api);
  await api.ensureLocalBackupFolder(true);
  const key = await api.getOrCreateLocalFolderRecoveryKey(folder);
  const oldEnvelope = await crypto.encryptBackupPayload(payload);
  const name = policy.makeBackupFileName("2026-09-01", "manual"), raw = JSON.stringify(oldEnvelope);
  const migrate = functions("src/services/backup.ts", ["LOCAL_BACKUP_KDF_NAME", "LEGACY_BACKUP_KDF_NAME", "migrateLegacyLocalBackups"], {
    ...api, ...crypto, storage: f.storage, ensureLocalBackupDirectory: async () => ({}), readDirectoryFiles: () => [name],
    File: class { size = Buffer.byteLength(raw); async text() { return raw; } }, MAX_BACKUP_BYTES: 1024 * 1024,
    isBackupFileName: policy.isBackupFileName, assertBackupSize: () => {}, parseBackupPayload: async (text) => crypto.decryptBackupPayload(JSON.parse(text)),
  }).migrateLegacyLocalBackups;
  await migrate(folder, key);
  const migrated = JSON.parse(f.files.get(uriFor(name)));
  assert.equal(migrated.kdf.name, "SHA256-LOCAL-FOLDER-KEY");
  assert.equal(JSON.stringify(await cryptoApi(api, "").decryptBackupPayload(migrated)), JSON.stringify(payload));
  assert.equal(oldEnvelope.kdf.name, "SHA256-DEVICE-KEY");
  f.files.delete(uriFor(name)); // simulate later retention pruning
  await migrate(folder, key);
  assert.ok(!f.files.has(uriFor(name)), "a pruned migrated file must not be recreated on every backup");
});

test("oversized folder files are rejected before reading and serialized operations recover after failure", async () => {
  const f = fixture(), api = f.load();
  await api.ensureLocalBackupFolder(true);
  f.files.set(uriFor("large.localscoutbackup"), "x".repeat(100));
  f.own("large.localscoutbackup");
  await assert.rejects(api.readLocalFolderFile(uriFor("large.localscoutbackup"), 50), /BACKUP_IMPORT_TOO_LARGE/);
  const order = [];
  const first = api.withLocalBackupStorage(async () => { order.push("first"); throw Error("failed"); });
  const second = api.withLocalBackupStorage(async () => { order.push("second"); return "saved"; });
  await assert.rejects(first, /failed/);
  assert.equal(await second, "saved");
  assert.deepEqual(order, ["first", "second"]);
});

test("local creation retains exactly one manual and one automatic backup, overriding stale retention settings", async () => {
  const f = fixture(), api = f.load();
  let generation = 0;
  const create = functions("src/services/backup.ts", ["createEncryptedPlacesBackup"], {
    ...api, ...cryptoApi(api), Platform: { OS: "android" }, BACKUP_RETENTION: policy.BACKUP_RETENTION,
    awaitPendingPlaceWrites: async () => {}, createDatabaseBackupPayload: async () => payload,
    migrateLegacyLocalBackups: async () => {}, assertBackupSize: () => {}, makeBackupFileName: policy.makeBackupFileName,
    safeTimestamp: () => `2026-10-${String(++generation).padStart(2, "0")}`,
  }).createEncryptedPlacesBackup;
  for (const kind of ["manual", "automatic"]) {
    for (let index = 0; index < 3; index++) await create([], "local", { kind, retention: 4 });
  }
  const backups = [...f.files.keys()].filter((name) => name.endsWith(".localscoutbackup"));
  assert.equal(backups.length, 2);
  assert.equal(backups.filter((name) => name.endsWith("-manual.localscoutbackup")).length, 1);
  assert.equal(backups.filter((name) => name.endsWith("-automatic.localscoutbackup")).length, 1);
  const before = [...f.files.entries()];
  f.failWrite = true;
  await assert.rejects(create([], "local", { kind: "automatic" }), /disk full/);
  assert.deepEqual([...f.files.entries()], before, "failed replacement must retain both previous backups and key");
});

test("denied restore access reports a permission error and preserves all public backup files", async () => {
  const f = fixture(), api = f.load();
  await api.ensureLocalBackupFolder(true);
  await api.getOrCreateLocalFolderRecoveryKey(folder);
  const before = [...f.files.entries()];
  f.uninstall();
  f.restoreAccessAllowed = false;
  await assert.rejects(api.requestLocalBackupRestoreAccess(), /LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED/);
  assert.deepEqual([...f.files.entries()], before);
  assert.equal(f.pickerCount, 1);
});

test("Local Restore uses owned downloads directly and reconnects once after reinstall through folder access", async () => {
  const f = fixture(), api = f.load();
  const key = await api.getOrCreateLocalFolderRecoveryKey(folder);
  const envelope = await cryptoApi(api).encryptBackupPayload(payload, undefined, undefined, key);
  await api.writeLocalFolderFile(folder, policy.makeBackupFileName("2026-10-01", "manual"), JSON.stringify(envelope));
  const restoreSource = () => functions("src/services/backup.ts", ["readBackupSource"], {
    ...f.load(), Platform: { OS: "android" }, readLatestLocalBackupFile: async () => undefined,
  }).readBackupSource("local");
  assert.equal((await restoreSource()).empty, false);
  assert.equal(f.pickerCount, 0);
  f.uninstall();
  const restored = await restoreSource();
  assert.equal(f.pickerCount, 1);
  assert.equal(JSON.stringify(await cryptoApi(f.load(), "").decryptBackupPayload(JSON.parse(restored.contents))), JSON.stringify(payload));
  await restoreSource();
  assert.equal(f.pickerCount, 1);
  const before = [...f.files.entries()];
  f.uninstall();
  f.restoreAccessAllowed = false;
  await assert.rejects(restoreSource(), /LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED/);
  assert.deepEqual([...f.files.entries()], before, "canceling must not change backups or keys");
});

test("older Android uses a folder grant for manual backup and never prompts from background jobs", async () => {
  const f = fixture(28), api = f.load();
  await assert.rejects(api.ensureLocalBackupFolder(false), /LOCAL_BACKUP_RESTORE_ACCESS_REQUIRED/);
  assert.equal(f.pickerCount, 0);
  await api.ensureLocalBackupFolder(true);
  await api.getOrCreateLocalFolderRecoveryKey(folder);
  assert.equal(f.pickerCount, 1);
  await api.ensureLocalBackupFolder(false);
  await api.ensureLocalBackupFolder(true);
  assert.equal(f.pickerCount, 1);
});
