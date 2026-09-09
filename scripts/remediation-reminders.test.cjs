const test = require("node:test");
const assert = require("node:assert/strict");
const { functions, deferred } = require("./test-support.cjs");
function fixture() {
  const permission = deferred(),
    entered = deferred(),
    cancelled = [],
    created = [];
  const api = functions(
    "src/services/notifications.ts",
    [
      "reminderEpoch",
      "itemNotificationVersions",
      "reconcileShoppingReminders",
      "scheduleDueDateNotification",
      "cancelScheduledNotificationsForItem",
    ],
    {
      getDataGeneration: () => 0,
      isDataGenerationCurrent: () => true,
      requestNotificationPermission: () => {
        entered.resolve();
        return permission.promise;
      },
      i18n: { t: (k) => k },
      ALERT_CHANNEL_ID: "alerts",
      Notifications: {
        getAllScheduledNotificationsAsync: async () => [
          { identifier: "old", content: { data: { type: "dueDate", itemId: "gone" } } },
          { identifier: "other", content: { data: { type: "other" } } },
        ],
        cancelScheduledNotificationAsync: async (id) => cancelled.push(id),
        scheduleNotificationAsync: async (data) => {
          created.push(data);
          return "new";
        },
        AndroidNotificationPriority: { HIGH: 1 },
        SchedulableTriggerInputTypes: { DATE: "date" },
      },
    }
  );
  return { api, permission, entered, cancelled, created };
}
test("restoring an empty list cancels absent reminders and preserves unrelated notifications", async () => {
  const f = fixture();
  await f.api.reconcileShoppingReminders([], { replaceAll: true });
  assert.deepEqual(f.cancelled, ["old"]);
});
test("cancel during permission prompt prevents a late reminder", async () => {
  const f = fixture();
  const pending = f.api.scheduleDueDateNotification({ id: "new", serviceName: "milk", notificationsEnabled: true, dueDate: "2099-01-01" });
  await f.entered.promise;
  await f.api.cancelScheduledNotificationsForItem("new");
  f.permission.resolve({ granted: true });
  await pending;
  assert.equal(f.created.length, 0);
});
