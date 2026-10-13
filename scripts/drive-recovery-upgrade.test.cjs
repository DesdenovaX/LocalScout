const assert = require("node:assert/strict");
const test = require("node:test");
const { functions } = require("./test-support.cjs");

test("an enabled Drive schedule replaces legacy device-key cloud backups promptly", () => {
  const now = Date.now();
  let recoveryReady = false;
  let migrationAttempt = 0;
  const lastAttemptAt = now - 60 * 60 * 1000;
  const api = functions(
    "src/services/autoBackup.ts",
    ["DRIVE_RECOVERY_READY_KEY", "DRIVE_RECOVERY_ATTEMPT_KEY", "RETRY_DELAY_MS", "FREQUENCY_MS", "isAutomaticBackupDue"],
    {
      storage: { getString: (key) => key.includes("attempt") ? String(migrationAttempt) : recoveryReady ? "1" : undefined },
      getAutoBackupSettings: () => ({ localEnabled: true, googleDriveEnabled: true, frequency: "daily" }),
      getAutoBackupStatus: () => ({
        local: { lastSuccessAt: now - 7 * 60 * 60 * 1000, lastAttemptAt },
        googleDrive: { lastSuccessAt: now - 7 * 60 * 60 * 1000, lastAttemptAt },
      }),
    }
  );
  assert.equal(api.isAutomaticBackupDue("googleDrive", now), true);
  assert.equal(api.isAutomaticBackupDue("local", now), false);
  recoveryReady = true;
  assert.equal(api.isAutomaticBackupDue("googleDrive", now), false);
  recoveryReady = false;
  migrationAttempt = now - 60 * 60 * 1000;
  assert.equal(api.isAutomaticBackupDue("googleDrive", now), false);
});
