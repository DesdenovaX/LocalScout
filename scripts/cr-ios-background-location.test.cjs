const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-24: iOS background location capability is configured", () => {
  const app = read("app.json");
  const parsed = JSON.parse(app);
  // SDK 57 requires UIBackgroundModes location for background tracking.
  const modes = parsed.expo.ios?.infoPlist?.UIBackgroundModes;
  assert.ok(
    Array.isArray(modes) && modes.includes("location"),
    "ios.infoPlist.UIBackgroundModes must include location"
  );
  // The expo-location plugin must enable iOS background location for prebuild.
  const plugins = parsed.expo.plugins ?? [];
  const locationPlugin = plugins.find((entry) => Array.isArray(entry) && entry[0] === "expo-location");
  assert.ok(
    locationPlugin && locationPlugin[1]?.isIosBackgroundLocationEnabled === true,
    "expo-location plugin must enable isIosBackgroundLocationEnabled"
  );
});
