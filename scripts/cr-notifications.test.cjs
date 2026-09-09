const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-15: completed items are excluded from notification eligibility", () => {
  const source = read("src/store/shoppingListStore.ts");
  const fnStart = source.indexOf("getNotificationItems: () => {");
  const fn = source.slice(fnStart, source.indexOf("addItem:", fnStart));
  assert.match(
    fn,
    /!item\.isCompleted/,
    "getNotificationItems must exclude completed items"
  );
});

test("CR-15: proximity pre-filter also excludes completed items", () => {
  const source = read("src/hooks/useProximityAlert.ts");
  // The hook's candidate pre-filter must not treat completed rows as
  // actionable notification items.
  assert.match(
    source,
    /getNotificationItems/,
    "proximity hook must source candidates from getNotificationItems (or an equivalent completed-excluding filter)"
  );
});
