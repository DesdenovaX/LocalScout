const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("add sheet uses one snap level", () => {
  const s = read("src/screens/ShoppingListScreen.tsx");
  assert.match(s, /snapPoints=\{\[\"56%\"\]\}/);
  assert.match(s, /enableDynamicSizing=\{false\}/);
  assert.doesNotMatch(s, /snapPoints=\{\[\"56%\",\s*\"90%\"\]\}/);
});

test("service and quantity fields share one row", () => {
  const s = read("src/screens/ShoppingListScreen.tsx");
  assert.match(s, /sheetFieldRow/);
  assert.match(s, /servicePlaceholder/);
  assert.match(s, /quantityShortPlaceholder/);
});

test("priority chips and due date share a compact row", () => {
  const s = read("src/screens/ShoppingListScreen.tsx");
  assert.match(s, /priorityDateRow/);
  assert.match(s, /dueDateOptional/);
});
