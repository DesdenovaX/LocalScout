const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("category results pins its title bar above the scrolling list", () => {
  const source = read("src/screens/CategoryResultsScreen.tsx");
  const header = source.indexOf("styles.titleRow");
  const list = source.indexOf("<FlatList");
  assert.ok(header > -1 && list > -1, "the screen must render a title bar and a list");
  assert.ok(header < list, "the title bar must sit outside the list so it cannot scroll away");
  // The bar must not live inside the list header any more.
  const listHeader = source.slice(source.indexOf("ListHeaderComponent"));
  assert.doesNotMatch(listHeader, /styles\.titleRow/, "the title row must not be a list header");
});

test("place details pins its top bar above the content scroll view", () => {
  const source = read("src/screens/PlaceDetailsScreen.tsx");
  const bar = source.indexOf("styles.detailTopBar");
  const scroller = source.indexOf('<ScrollView contentContainerStyle={[styles.content');
  assert.ok(bar > -1 && scroller > -1, "the screen must render a top bar and a content scroll view");
  assert.ok(bar < scroller, "the top bar must be rendered before the scroll view (outside it)");
  // contentWidth already excludes the horizontal padding, so padding belongs on
  // the wrapper — resizing the bar would inset the back/menu controls twice.
  const barStyle = source.slice(bar, bar + 220);
  assert.doesNotMatch(barStyle, /paddingHorizontal/, "padding must stay on the wrapper, not the bar");
});

test("add place pins its header above the form scroll view", () => {
  const source = read("src/screens/AddPlaceScreen.tsx");
  const header = source.indexOf("styles.premiumHeader");
  const form = source.indexOf("ref={formScrollRef}");
  assert.ok(header > -1 && form > -1, "the form must render a header and a scroll view");
  assert.ok(header < form, "the header must be outside the form scroll view");
});

test("the already-correct screens keep their header outside the list", () => {
  for (const screen of ["src/screens/DirectoryScreen.tsx", "src/screens/ShoppingListScreen.tsx"]) {
    const source = read(screen);
    const header = source.indexOf("styles.header");
    const list = source.indexOf("<FlatList");
    assert.ok(header > -1 && list > -1, `${screen} must render a header and a list`);
    assert.ok(header < list, `${screen}: the header must stay above the list`);
  }
});
