const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");

const root = process.cwd();
const textSource = fs.readFileSync(path.join(root, "src/services/shoppingText.ts"), "utf8");
const screenSource = fs.readFileSync(path.join(root, "src/screens/ShoppingListScreen.tsx"), "utf8");

async function loadShoppingText() {
  const stripped = stripTypeScriptTypes(textSource, { mode: "transform" });
  return import(`data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`);
}

test("dictation splits items even when the user pauses instead of saying و", async () => {
  const { formatDictationPreview } = await loadShoppingText();
  // Exact transcript shape from the user's screenshot (no separators, pauses only).
  assert.deepEqual(formatDictationPreview("لحمه 2 كيلو نص بطاطس 20 كيلو"), [
    { quantity: "2.5 KG", name: "لحمه" },
    { quantity: "20 KG", name: "بطاطس" },
  ]);
  // English quantity-first ordering with pauses.
  assert.deepEqual(formatDictationPreview("2.5 kg sugar 3 bags rice"), [
    { quantity: "2.5 KG", name: "Sugar" },
    { quantity: "3 bags", name: "Rice" },
  ]);
  // Multi-word item names must not split mid-name.
  assert.deepEqual(formatDictationPreview("5 اكياس حاجة تانية 2 كيلو رز"), [
    { quantity: "5 bags", name: "حاجة تانية" },
    { quantity: "2 KG", name: "رز" },
  ]);
  // Explicit separators still work.
  assert.deepEqual(formatDictationPreview("سكر اتنين كيلو ونص، وخمسة اكياس رز"), [
    { quantity: "2.5 KG", name: "سكر" },
    { quantity: "5 bags", name: "رز" },
  ]);
});

test("an Arabic item without an English translation does not render twice", () => {
  // The English slot must not fall back to the raw item name.
  assert.doesNotMatch(screenSource, /\{englishValue \|\| itemName\}/);
});

test("common grocery items bias speech recognition", async () => {
  const { getQuantityVocabulary } = await loadShoppingText();
  const vocabulary = getQuantityVocabulary();
  for (const word of ["بطاطس", "لحمه", "رز", "دقيق", "سكر"]) {
    assert.ok(vocabulary.includes(word), `vocabulary should contain ${word}`);
  }
});
