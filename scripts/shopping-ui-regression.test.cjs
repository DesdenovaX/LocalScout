const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("Shopping tab owns list forms while the center action is only Add", () => {
  const nav = read("src/navigation/AppNavigator.tsx");
  const screen = read("src/screens/ShoppingListScreen.tsx");
  assert.match(screen, /sheetOpen/);
  assert.match(screen, /icon: "mic"/);
  assert.match(screen, /icon: "plus"/);
  assert.match(nav, /route\.name === "AddPlace"/);
});

test("empty shopping state provides a direct add-item CTA", () => {
  const screen = read("src/screens/ShoppingListScreen.tsx");
  assert.match(screen, /shopping\.addFirstItem|shopping\.addItem/);
  assert.match(screen, /setSheetOpen\(true\)/);
});

test("Save is disabled until a non-empty service name exists", () => {
  const screen = read("src/screens/ShoppingListScreen.tsx");
  assert.match(screen, /title=\{t\("common\.save"\)\}[\s\S]{0,220}disabled=\{!serviceName\.trim\(\)\}/);
});

test("Explorer Mode has explicit disabled accessibility state when empty", () => {
  const screen = read("src/screens/ShoppingListScreen.tsx");
  assert.match(screen, /accessibilityState=\{\{ disabled: !hasAnyListItems/);
  assert.match(screen, /disabled=\{!hasAnyListItems/);
});
