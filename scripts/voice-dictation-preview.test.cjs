const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");

const root = process.cwd();
const textSource = fs.readFileSync(path.join(root, "src/services/shoppingText.ts"), "utf8");
const screenSource = fs.readFileSync(path.join(root, "src/screens/ShoppingListScreen.tsx"), "utf8");
const translationsEn = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/translations/en.json"), "utf8"));
const translationsAr = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/translations/ar.json"), "utf8"));

async function loadShoppingText() {
  const stripped = stripTypeScriptTypes(textSource, { mode: "transform" });
  return import(`data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`);
}

test("live dictation splits the transcript into one line per item", async () => {
  const { formatDictationPreview } = await loadShoppingText();
  // Multi-item voice transcript: quantities + names, conjunctions and punctuation included.
  assert.deepEqual(formatDictationPreview("عايز اتنين كيلو ونص سكر، وخمسة اكياس رز وعايز حاجة تانية"), [
    { quantity: "2.5 KG", name: "سكر" },
    { quantity: "5 bags", name: "رز" },
    { quantity: undefined, name: "حاجة تانية" },
  ]);
  // Single quantity-phrase transcript.
  assert.deepEqual(formatDictationPreview("تلاتة كيلو ونص دقيق"), [{ quantity: "3.5 KG", name: "دقيق" }]);
  // Plain item without a quantity.
  assert.deepEqual(formatDictationPreview("لبن"), [{ quantity: undefined, name: "لبن" }]);
  // Quantity suffix ordering.
  assert.deepEqual(formatDictationPreview("رز اربعة طبق"), [{ quantity: "4 plates", name: "رز" }]);
  // Empty/whitespace input yields no lines.
  assert.deepEqual(formatDictationPreview("   "), []);
});

test("the dictation modal renders live per-item lines from the transcript", () => {
  assert.match(screenSource, /formatDictationPreview\(voice\.transcript/);
  assert.match(screenSource, /voiceItemLine/);
  assert.match(screenSource, /voiceItemQuantity/);
  assert.match(screenSource, /voiceItemName/);
  // The old single-blob transcript rendering is replaced.
  assert.doesNotMatch(screenSource, /\{voice\.transcript\.trim\(\) \|\| t\("shopping\.voiceTranscriptPlaceholder"\)\}/);
  assert.ok(typeof translationsEn["shopping.voiceDictationHint"] === "string");
  assert.ok(typeof translationsAr["shopping.voiceDictationHint"] === "string");
});
