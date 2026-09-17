const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "src/screens/ProfileScreen.tsx"), "utf8");

test("the settings detail header sits outside the scroll container", () => {
  const detail = source.slice(source.indexOf("function SettingsDetail"), source.indexOf("function TermManagerBlock"));
  // The header must be a sibling of the ScrollView, not a child of it.
  const headerIdx = detail.indexOf("const header = (");
  const scrollIdx = detail.indexOf("styles.pageScroll");
  assert.ok(headerIdx > -1, "the detail header must be extracted");
  assert.ok(scrollIdx > headerIdx, "the header must be built before the scroll container");
  const scrollBlock = detail.slice(scrollIdx, detail.indexOf("</ScrollView>", scrollIdx));
  assert.doesNotMatch(scrollBlock, /styles\.detailHeader/, "the header must not render inside the scroller");
  assert.doesNotMatch(scrollBlock, /common\.back/, "the back control must not scroll away");
});

test("the settings home header is pinned above a flexing scroll region", () => {
  const home = source.slice(source.indexOf("const renderHome = () => ("), source.indexOf("const renderAppearance = () => ("));
  const headerIdx = home.indexOf("styles.detailHeader");
  const scrollIdx = home.indexOf("<ScrollView");
  assert.ok(headerIdx > -1 && scrollIdx > headerIdx, "the home title must precede the scroller");
  const scrollBlock = home.slice(scrollIdx, home.indexOf("</ScrollView>", scrollIdx));
  assert.doesNotMatch(scrollBlock, /profile\.title/, "the page title must not scroll with the content");
  assert.match(home, /style=\{styles\.pageScroll\}/, "the scroll region must take the remaining height");
});

test("every settings detail page keeps a scrollable body", () => {
  const detail = source.slice(source.indexOf("function SettingsDetail"), source.indexOf("function TermManagerBlock"));
  assert.match(detail, /contentContainerStyle=\{\[styles\.content/, "the body keeps its content padding");
  assert.match(source, /pageScroll: \{\s*flex: 1,\s*\}/, "pageScroll must flex to the remaining space");
  // The fixed variant (categories, with its own inner list) keeps flex too.
  assert.match(detail, /styles\.detailContentFixed/);
});
