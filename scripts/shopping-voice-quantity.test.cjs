const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");

const root = process.cwd();
const textSource = fs.readFileSync(path.join(root, "src/services/shoppingText.ts"), "utf8");
const screenSource = fs.readFileSync(path.join(root, "src/screens/ShoppingListScreen.tsx"), "utf8");
const storeSource = fs.readFileSync(path.join(root, "src/store/shoppingListStore.ts"), "utf8");
const voiceSource = fs.readFileSync(path.join(root, "src/services/voiceExtraction.ts"), "utf8");

async function loadModule(source) {
  const stripped = stripTypeScriptTypes(source, { mode: "transform" });
  const url = `data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`;
  return import(url);
}

test("Arabic spoken half and quarter quantities normalize across units and digits", async () => {
  const { cleanShoppingQuantity, localizeShoppingQuantity } = await loadModule(textSource);
  const cases = [
    ["كيلو ونص", "1.5 KG"],
    ["كيلو و نص", "1.5 KG"],
    ["كيلو ونصف", "1.5 KG"],
    ["اتنين كيلو ونص", "2.5 KG"],
    ["اثنين كيلو و نصف", "2.5 KG"],
    ["٢ كيلو ونص", "2.5 KG"],
    ["إتنين كِيلو و نِص", "2.5 KG"],
    ["تنين كيلو ونص", "2.5 KG"],
    ["متر ونص", "1.5 m"],
    ["مترين ونص", "2.5 m"],
    ["اتنين متر ونص", "2.5 m"],
    ["كيلو وربع", "1.25 KG"],
    ["نص كيلو", "0.5 KG"],
    ["2.5 كيلو", "2.5 KG"],
    ["٢٫٥ كيلو", "2.5 KG"],
    ["2,5 كيلو", "2.5 KG"],
    ["1/2 كيلو", "0.5 KG"],
    ["١ / ٢ كيلو", "0.5 KG"],
    ["1½ كيلو", "1.5 KG"],
  ];
  for (const [input, expected] of cases) {
    assert.equal(localizeShoppingQuantity(input, "en"), expected, input);
    assert.equal(localizeShoppingQuantity(cleanShoppingQuantity(input), "en"), expected, `${input} after clean`);
  }
});

test("quantity-only text is not mistaken for an item name", async () => {
  const { splitShoppingQuantity } = await loadModule(textSource);
  assert.deepEqual(splitShoppingQuantity("كيلو ونص"), { name: "كيلو ونص", quantity: undefined });
});

test("splitShoppingQuantity keeps compound Arabic quantities out of the item name", async () => {
  const { splitShoppingQuantity } = await loadModule(textSource);
  assert.deepEqual(splitShoppingQuantity("اتنين كيلو ونص سكر"), { name: "سكر", quantity: "2.5 KG" });
  assert.deepEqual(splitShoppingQuantity("سكر اتنين كيلو ونص"), { name: "سكر", quantity: "2.5 KG" });
  assert.deepEqual(splitShoppingQuantity("اتنين متر ونص سلك"), { name: "سلك", quantity: "2.5 m" });
  assert.deepEqual(splitShoppingQuantity("2.5 kg rice"), { name: "Rice", quantity: "2.5 KG" });
});

test("voice-to-saved-item path normalizes extracted quantity before store insertion", () => {
  assert.match(voiceSource, /quantity\?:\s*string/);
  assert.match(screenSource, /normalizeVoiceShoppingDraft\(item\)/);
  assert.match(screenSource, /normalizeVoiceShoppingDraft\(\{ serviceName: transcript \}\)/);
  assert.match(screenSource, /saveDrafts\(/);
  assert.match(screenSource, /quantity: item\.quantity/);
  assert.match(screenSource, /shoppingItemPipeline/);
  assert.match(storeSource, /normalizeShoppingItemFields\(draft\.serviceName, draft\.quantity\)/);
  assert.match(storeSource, /normalizeShoppingItemFields\(draft\.serviceName, draft\.quantity\)/);
});

test("location action remains disabled when reconciliation fails to publish", () => {
  const refreshIndex = screenSource.indexOf("const reconcileLinks = useCallback");
  const refreshEffect = screenSource.slice(refreshIndex, screenSource.indexOf("const retryLinks", refreshIndex));
  assert.match(refreshEffect, /setLinksReady\(false\)/);
  assert.match(refreshEffect, /try/);
  assert.match(refreshEffect, /const refreshed = await refreshLinks\(\)/);
  assert.match(refreshEffect, /if \(refreshed\)/);
  assert.match(refreshEffect, /catch/);
  assert.match(refreshEffect, /setLinksRefreshFailed\(true\)/);
  assert.match(screenSource, /disabled=\{!linksReady \|\| !item\.isLinked\}/);
  assert.match(screenSource, /title=\{t\(\"shopping\.retryLinks\"\)\}/);
  assert.match(storeSource, /refreshLinks: \(\) => linkRefresh\.refresh\(\)/);
  assert.match(storeSource, /refreshLinks: \(\) => Promise<boolean>/);
  assert.match(storeSource, /createShoppingLinkRefreshCoordinator/);
});
