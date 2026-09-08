const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = process.cwd();
const shoppingSource = fs.readFileSync(path.join(root, "src/screens/ShoppingListScreen.tsx"), "utf8");
const inputSource = fs.readFileSync(path.join(root, "src/components/ui/InputField.tsx"), "utf8");
const english = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/translations/en.json"), "utf8"));
const arabic = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/translations/ar.json"), "utf8"));
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));

test("shopping add fields give their outer layout wrappers the half-width flex", () => {
  const fieldRowStart = shoppingSource.indexOf("<View style={styles.sheetFieldRow}>");
  const fieldRowEnd = shoppingSource.indexOf("</View>", fieldRowStart);
  assert.ok(fieldRowStart >= 0 && fieldRowEnd > fieldRowStart);
  const fieldRow = shoppingSource.slice(fieldRowStart, fieldRowEnd);

  assert.equal((fieldRow.match(/wrapperStyle=\{styles\.sheetInput\}/g) || []).length, 2);
  assert.match(shoppingSource, /sheetServiceField:\s*\{[\s\S]*?flex:\s*1\.6/);
  assert.match(shoppingSource, /sheetQuantityField:\s*\{[\s\S]*?flex:\s*0\.8/);
  assert.match(fieldRow, /outerStyle=\{styles\.sheetServiceField\}/);
  assert.match(fieldRow, /outerStyle=\{styles\.sheetQuantityField\}/);
  assert.match(fieldRow, /shopping\.quantityShortPlaceholder/);
});

test("InputField applies outerStyle outside the input well", () => {
  assert.match(inputSource, /outerStyle\?:\s*StyleProp<ViewStyle>/);
  assert.match(inputSource, /\[styles\.outer,\s*outerStyle\]/);
  assert.match(inputSource, /\[\s*styles\.wrapper,/);
});

test("keeps the persistent tab bar visible while the shopping sheet is open", () => {
  assert.doesNotMatch(shoppingSource, /tabBarStyle:\s*sheetOpen\s*\?/);
  assert.match(shoppingSource, /useBottomTabBarHeight/);
  assert.match(shoppingSource, /paddingBottom:\s*tabBarHeight\s*\+\s*spacing\.md/);
});

test("uses a themed due-date action instead of the cyan secondary palette", () => {
  const priorityStart = shoppingSource.indexOf('<View style={styles.priorityDateRow}>');
  const priorityEnd = shoppingSource.indexOf('          </View>\n          {dueDate ?', priorityStart);
  const section = shoppingSource.slice(priorityStart, priorityEnd);
  assert.match(section, /variant="quiet"/);
  assert.doesNotMatch(section, /variant="secondary"/);
});

test("priority controls are equal-sized color-coded icon-free buttons", () => {
  const priorityStart = shoppingSource.indexOf('<View style={styles.priorityDateRow}>');
  const priorityEnd = shoppingSource.indexOf('          </View>\n          {dueDate ?', priorityStart);
  const section = shoppingSource.slice(priorityStart, priorityEnd);
  assert.doesNotMatch(section, /<KeywordChip/);
  assert.match(section, /styles\.priorityChip/);
  assert.match(section, /colors\.danger/);
  assert.match(section, /colors\.warning/);
  assert.match(section, /colors\.success/);
  assert.match(shoppingSource, /priorityChip:\s*\{[\s\S]*?width:\s*44[\s\S]*?height:\s*40/);
});

test("bundles the configured default notification sound in the Android native resources", () => {
  const plugins = appJson.expo.plugins;
  const notificationsPlugin = plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === "expo-notifications");
  assert.deepEqual(notificationsPlugin[1].sounds, ["./assets/sounds/localscout_default.mp3"]);
  assert.ok(fs.existsSync(path.join(root, "android/app/src/main/res/raw/localscout_default.mp3")));
});

test("shopping item count uses singular English wording for one item", () => {
  assert.equal(english["shopping.itemCount_one"], "{{count}} item");
  assert.equal(english["shopping.itemCount_other"], "{{count}} items");
  assert.ok(typeof arabic["shopping.itemCount_one"] === "string");
  assert.ok(typeof arabic["shopping.itemCount_other"] === "string");
});
