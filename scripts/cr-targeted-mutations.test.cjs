const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-22: normal shopping mutations use targeted writes, not whole-snapshot rewrites", () => {
  const db = read("src/services/appDatabase.ts");

  // Targeted row-level writers must exist.
  assert.match(db, /export function upsertShoppingListSync/, "targeted list writer must exist");
  assert.match(db, /export function upsertShoppingItemSync/, "targeted item writer must exist");
  assert.match(db, /export function deleteShoppingItemSync/, "targeted item delete must exist");
  // Selecting the active list must be a lightweight app_json write, not a
  // full snapshot rewrite.
  assert.match(db, /export function writeActiveShoppingListSync/, "active-list write must be lightweight");

  const store = read("src/store/shoppingListStore.ts");
  // selectList must not go through the whole-snapshot persist.
  const select = store.slice(
    store.indexOf("selectList: (id) => {"),
    store.indexOf("addList: (name)")
  );
  assert.doesNotMatch(
    select,
    /persist\(/,
    "selectList must not rewrite the entire dataset"
  );
  assert.match(
    select,
    /writeActiveShoppingListSync/,
    "selectList uses the lightweight active-list write"
  );
  // Item-level mutations must use the targeted writers.
  const remove = store.slice(
    store.indexOf("removeItem: (id) => {"),
    store.indexOf("refreshLinks: async")
  );
  assert.match(
    remove,
    /deleteShoppingItemSync/,
    "item removal uses the targeted delete"
  );
});
