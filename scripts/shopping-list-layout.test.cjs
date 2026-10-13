const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = process.cwd();
const shoppingSource = fs.readFileSync(path.join(root, "src/screens/ShoppingListScreen.tsx"), "utf8");
const inputSource = fs.readFileSync(path.join(root, "src/components/ui/InputField.tsx"), "utf8");
const bottomSheetSource = fs.readFileSync(path.join(root, "src/components/ui/BottomSheet.tsx"), "utf8");
const shoppingTranslationSource = fs.readFileSync(path.join(root, "src/services/shoppingItemTranslations.ts"), "utf8");
const shoppingTextSource = fs.readFileSync(path.join(root, "src/services/shoppingText.ts"), "utf8");
const shoppingStoreSource = fs.readFileSync(path.join(root, "src/store/shoppingListStore.ts"), "utf8");
const english = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/translations/en.json"), "utf8"));
const arabic = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/translations/ar.json"), "utf8"));
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));

function prioritySection() {
  const start = shoppingSource.indexOf('<View style={styles.priorityDateRow}>');
  const end = shoppingSource.indexOf('          </View>\n          {dueDate ?', start);
  return shoppingSource.slice(start, end);
}

test("shopping add fields give the service field more width than quantity", () => {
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

test("keeps the add-item sheet compact with one fixed snap position", () => {
  assert.match(shoppingSource, /snapPoints=\{\["56%"\]\} enableDynamicSizing=\{false\}/);
  assert.match(bottomSheetSource, /enableDynamicSizing\?:\s*boolean/);
  assert.match(bottomSheetSource, /enableDynamicSizing = true/);
  assert.match(bottomSheetSource, /enableDynamicSizing=\{enableDynamicSizing\}/);
});

test("uses a themed due-date action instead of the cyan secondary palette", () => {
  const section = prioritySection();
  assert.match(section, /variant="quiet"/);
  assert.doesNotMatch(section, /variant="secondary"/);
});

test("priority controls offer localized Normal and High with green and red bells", () => {
  const section = prioritySection();
  assert.doesNotMatch(section, /<KeywordChip/);
  assert.match(section, /styles\.priorityChip/);
  assert.match(section, /colors\.danger/);
  assert.doesNotMatch(section, /colors\.warning|\"medium\"|\"low\"/);
  assert.match(section, /colors\.success/);
  assert.match(section, /\["normal", "high"\]/);
  assert.match(section, /<BellRing/);
  assert.match(shoppingSource, /priorityChip:\s*\{[\s\S]*?minWidth:\s*72[\s\S]*?height:\s*40/);
});

test("common shopping items do not remain on the translation-pending placeholder", () => {
  for (const term of ["Flour", "Sugar", "Rice"]) {
    assert.match(shoppingTranslationSource, new RegExp(`en: "${term}"`));
  }
  assert.doesNotMatch(shoppingSource, /Translation pending|الترجمة قيد التجهيز/);
});

test("card quantities normalize Arabic phrases to English numeric units", async () => {
  const { stripTypeScriptTypes } = require("node:module");
  const moduleUrl = `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(shoppingTextSource)).toString("base64")}`;
  const { localizeShoppingQuantity } = await import(moduleUrl);
  assert.equal(localizeShoppingQuantity("ثلاث أكياس", "en"), "3 bags");
  assert.equal(localizeShoppingQuantity("كيلو ونص", "en"), "1.5 KG");
});

test("notification bell color does not depend on place linkage", () => {
  const bellStart = shoppingSource.indexOf("styles.itemBellButton");
  const bellEnd = shoppingSource.indexOf("</Pressable>", bellStart);
  const bell = shoppingSource.slice(bellStart, bellEnd);
  assert.doesNotMatch(bell, /item\.isLinked\s*\?/);
  assert.match(bell, /BellRing size=\{18\} color=\{getPriorityColor\(item\.priority\)\}/);
});

test("shopping screen refreshes saved-place links when it gains focus", () => {
  assert.match(shoppingSource, /const refreshLinks = useShoppingListStore\(\(state\) => state\.refreshLinks\)/);
  const refreshIndex = shoppingSource.indexOf("const reconcileLinks = useCallback");
  const focusEffect = shoppingSource.slice(refreshIndex, shoppingSource.indexOf("const retryLinks", refreshIndex));
  assert.match(focusEffect, /setLinksReady\(false\)/);
  assert.match(focusEffect, /await refreshLinks\(\)/);
  assert.match(focusEffect, /setLinksReady\(true\)/);
  assert.match(focusEffect, /catch[\s\S]*setLinksRefreshFailed\(true\)/);
  assert.match(shoppingSource, /disabled=\{!linksReady \|\| !item\.isLinked\}/);
  assert.match(shoppingSource, /shopping\.retryLinks/);
});

test("saved-place reconciliation fails closed when the database is unavailable", () => {
  const coordinator = shoppingStoreSource.slice(
    shoppingStoreSource.indexOf("const linkRefresh = createShoppingLinkRefreshCoordinator"),
    shoppingStoreSource.indexOf("return {", shoppingStoreSource.indexOf("const linkRefresh = createShoppingLinkRefreshCoordinator"))
  );
  assert.match(coordinator, /queryLinkedPlaceInDatabase/);
  assert.match(coordinator, /createShoppingLinkRefreshCoordinator/);
  assert.match(shoppingStoreSource, /refreshLinks: \(\) => linkRefresh\.refresh\(\)/);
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
