const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-14: turning list notifications back on reschedules due reminders", () => {
  const source = read("src/store/shoppingListStore.ts");
  const fn = source.slice(
    source.indexOf("toggleListNotifications: (id) => {"),
    source.indexOf("toggleItemNotifications: (id) => {")
  );
  // The OFF branch cancels; the ON branch must RESCHEDULE future due
  // reminders for this list's eligible items (currently it does nothing).
  assert.match(
    fn,
    /scheduleDueDateNotification|reconcileShoppingReminders/,
    "toggle-on must reschedule due reminders for the list's items"
  );
  // Completed items are excluded from scheduling: the helper must filter
  // them (CR-15 interplay), and the toggle passes only eligible items.
  const helpers = read("src/services/notifications.ts");
  const reconcileFn = helpers.slice(
    helpers.indexOf("export async function reconcileShoppingReminders"),
    helpers.indexOf("export async function scheduleDueDateNotification")
  );
  assert.match(
    reconcileFn,
    /isCompleted/,
    "reconciliation must exclude completed items"
  );
});

test("CR-14: restore reconciles reminders from committed shopping state", () => {
  const source = read("src/screens/ProfileScreen.tsx");
  const restoreFn = source.slice(
    source.indexOf("const result = await pickAndRestoreEncryptedPlacesBackup"),
    source.indexOf("const updateAutoBackupFrequency")
  );
  // After hydrating shopping lists post-restore, reminders must be
  // reconciled: stale reminders for removed items canceled, restored
  // eligible items scheduled.
  assert.match(
    restoreFn,
    /reconcileShoppingReminders|cancelAllScheduledNotifications|scheduleDueDateNotification/,
    "restore flow must reconcile reminders with the restored dataset"
  );
});
