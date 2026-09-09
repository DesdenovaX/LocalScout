
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("feature permission requests can still prompt after first-run setup completed", () => {
  const source = read("src/services/permissions.ts");

  // requestFeaturePermission must not hard-suppress the OS prompt once
  // initial setup is done: a first-run denial (canAskAgain still true) must
  // remain recoverable from the feature screens (audit P1).
  assert.doesNotMatch(
    source,
    /!hasCompletedInitialPermissionSetup\(\)\)/,
    "feature requests must not be gated on hasCompletedInitialPermissionSetup"
  );

  // The prompt suppression must only apply while the OS says don't ask again.
  assert.match(
    source,
    /current\.granted \|\| current\.canAskAgain === false/,
    "prompting is skipped only for granted or permanently-denied permissions"
  );
});

test("proximity notifications deduplicate concurrent checks and cancel stale item reminders", () => {
  const notifications = read("src/services/notifications.ts");
  const shopping = read("src/store/shoppingListStore.ts");

  // In-flight lock so overlapping 20s ticks / AppState / background task
  // cannot both pass canNotify before either marks (audit P1 duplicates).
  assert.match(
    notifications,
    /inFlight|isNotifying|acquire/i,
    "expected a process-wide in-flight gate around proximity scheduling"
  );

  // Shopping mutations must cancel scheduled due-date notifications for
  // affected items (complete/delete/list delete/reset/notifications off).
  assert.match(
    shopping,
    /cancelScheduledNotificationsForItem|cancelScheduled/,
    "shopping store must cancel notifications for removed/completed items"
  );
});

test("proximity scan pre-filters candidates by distance and precomputes terms once", () => {
  const proximity = read("src/hooks/useProximityAlert.ts");
  assert.match(
    proximity,
    /prefilter|precompute|candidatesByDistance|withinRadius|distanceMeters\(/,
    "expected distance pre-filtering before per-item fuzzy matching"
  );
});
