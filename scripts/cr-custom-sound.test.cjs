const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-16: custom sound path is honest about system channel semantics", () => {
  const settings = read("src/services/notificationSettings.ts");
  // The custom path must provide a system-settings deep link, not silently
  // fall back to the channel default while the UI claims a custom sound.
  assert.match(
    settings,
    /openProximityChannelSoundSettings|channelSettingsIntent/,
    "custom sound must route to the actual Android channel sound settings"
  );

  const notifications = read("src/services/notifications.ts");
  const channelFn = notifications.slice(
    notifications.indexOf("async function ensureProximityNotificationChannel"),
    notifications.indexOf("export async function requestNotificationPermission")
  );
  // The custom channel must NOT claim a custom sound it cannot play; its
  // config must explicitly document the system-settings fallback.
  assert.match(
    channelFn,
    /system sound settings|system-settings/i,
    "custom channel config must document the system-settings fallback"
  );
});

test("CR-16: picker result is surfaced honestly when the URI cannot be applied", () => {
  const screen = read("src/screens/ProfileScreen.tsx");
  // After picking, the UI must tell the user the sound applies through the
  // system channel settings — not silently keep an in-app 'custom' state.
  assert.match(
    screen,
    /notifications\.customSoundNote/,
    "picker flow must explain the system-channel application path"
  );
});
