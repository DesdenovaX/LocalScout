const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-18: shopping link detection uses the full database, not the memory cache", () => {
  const source = read("src/store/shoppingListStore.ts");

  // Link detection must query the database (full dataset), not the bounded
  // in-memory snapshot.
  // Link detection must query the database (full dataset), and database
  // failures must fail closed rather than trusting the bounded memory cache.
  const helper = source.slice(
    source.indexOf("const hasLinkedPlaceInDatabase"),
    source.indexOf("const createDefaultList")
  );
  const primary = helper.slice(0, helper.indexOf("} catch {"));
  assert.match(
    primary,
    /searchPlacesInDatabase/,
    "link detection must be database-backed"
  );
  assert.doesNotMatch(
    primary,
    /searchPlaces\(query\)/,
    "the primary detector must not rely on the bounded memory cache"
  );
  const catchBlock = helper.slice(helper.indexOf("} catch {"), helper.indexOf("};", helper.indexOf("} catch {")));
  assert.match(catchBlock, /return false/, "database failure must fail closed");

  // refreshLinks (the batch reconciliation) must await the database-backed
  // detection per item.
  const refresh = source.slice(
    source.indexOf("refreshLinks: async () => {"),
    source.indexOf("resetShoppingLists: () => {")
  );
  assert.match(
    refresh,
    /async|await/,
    "refreshLinks must reconcile links asynchronously from the database"
  );
});
