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
    source.indexOf("const queryLinkedPlaceInDatabase"),
    source.indexOf("const createDefaultList")
  );
  const primary = helper.slice(0, helper.indexOf("const hasLinkedPlaceInDatabase"));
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
  // The coordinator owns the failure boundary so every caller, including
  // overlapping refreshes, receives false without publishing stale links.
  const coordinator = source.slice(
    source.indexOf("const linkRefresh = createShoppingLinkRefreshCoordinator"),
    source.indexOf("return {", source.indexOf("const linkRefresh = createShoppingLinkRefreshCoordinator"))
  );
  assert.match(coordinator, /createShoppingLinkRefreshCoordinator/);
  assert.match(coordinator, /queryLinkedPlaceInDatabase/);

  // refreshLinks (the batch reconciliation) must await the database-backed
  // detection per item.
  const refresh = source.slice(source.indexOf("const linkRefresh = createShoppingLinkRefreshCoordinator"), source.indexOf("resetShoppingLists: () => {"));
  assert.match(
    refresh,
    /async|await/,
    "refreshLinks must reconcile links asynchronously from the database"
  );
  assert.match(refresh, /queryLinkedPlaceInDatabase/);
  assert.match(source, /refreshLinks: \(\) => linkRefresh\.refresh\(\)/);
});
