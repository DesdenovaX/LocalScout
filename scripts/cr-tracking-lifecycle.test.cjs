const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-05: proximity tracking uses a serialized demand controller", () => {
  const hook = read("src/hooks/useProximityAlert.ts");
  const controller = read("src/services/trackingController.ts");
  assert.match(hook, /createTrackingController/);
  assert.match(hook, /getNotificationItems\(\)\.length/);
  assert.match(hook, /trackingController\.setDesired\(\(explorerModeEnabled && itemCount > 0\) \|\| manualBackground\)/);
  assert.match(hook, /manualBackground = hasManualPlaces && \(await Location\.getBackgroundPermissionsAsync\(\)\)\.granted/);
  assert.match(controller, /while \(dirty\)/);
  assert.match(controller, /pending = next\.catch/);
  assert.match(controller, /if \(!desired\)/);
  assert.match(controller, /if \(permitted && desired\)/);
});
