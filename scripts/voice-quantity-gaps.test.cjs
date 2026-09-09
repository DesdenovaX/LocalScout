const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");

const root = process.cwd();
const textSource = fs.readFileSync(path.join(root, "src/services/shoppingText.ts"), "utf8");
const voiceHookSource = fs.readFileSync(path.join(root, "src/hooks/useVoiceInput.ts"), "utf8");
const extractionSource = fs.readFileSync(path.join(root, "src/services/voiceExtraction.ts"), "utf8");

async function loadShoppingText() {
  const stripped = stripTypeScriptTypes(textSource, { mode: "transform" });
  return import(`data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`);
}

test("bare spoken number words become numeric quantities", async () => {
  const { cleanShoppingQuantity, splitShoppingQuantity } = await loadShoppingText();
  assert.equal(cleanShoppingQuantity("ثلاثه"), "3");
  assert.equal(cleanShoppingQuantity("تلاتة"), "3");
  assert.equal(cleanShoppingQuantity("اربعة"), "4");
  assert.equal(cleanShoppingQuantity("خمسة"), "5");
  assert.equal(cleanShoppingQuantity("عشرة"), "10");
  assert.equal(cleanShoppingQuantity("twelve"), "12", "English dictation numbers work");
  assert.equal(cleanShoppingQuantity("broadcast"), "broadcast", "unknown words stay raw, never numeric");
  const split = splitShoppingQuantity("ثلاثه دقيق");
  assert.equal(split.quantity, "3");
  assert.equal(split.name, "دقيق");
  const unknownSplit = splitShoppingQuantity("broadcast دقيق");
  assert.equal(unknownSplit.quantity, undefined, "unknown words are not extracted as quantities");
  assert.equal(unknownSplit.name, "Broadcast دقيق");
});

test("spoken plate and carton counters normalize like other units", async () => {
  const { cleanShoppingQuantity, splitShoppingQuantity } = await loadShoppingText();
  assert.equal(cleanShoppingQuantity("اربعة طبق"), "4 plates");
  assert.equal(cleanShoppingQuantity("طبقين"), "2 plates");
  assert.equal(cleanShoppingQuantity("كرتونة"), "1 carton");
  assert.equal(cleanShoppingQuantity("اتنين كرتونة"), "2 cartons");
  assert.deepEqual(splitShoppingQuantity("اربعة طبق رز"), { name: "رز", quantity: "4 plates" });
  assert.deepEqual(splitShoppingQuantity("رز اربعة طبق"), { name: "رز", quantity: "4 plates" });
  assert.deepEqual(splitShoppingQuantity("كرتونة لبن"), { name: "لبن", quantity: "1 carton" });
});

test("dictation punctuation no longer breaks quantity parsing", async () => {
  const { cleanShoppingQuantity } = await loadShoppingText();
  assert.equal(cleanShoppingQuantity("كيلو، ونص"), "1.5 KG");
  assert.equal(cleanShoppingQuantity("اتنين كيلو ونص."), "2.5 KG");
  assert.equal(cleanShoppingQuantity("2,5 كيلو"), "2.5 KG", "decimal comma still works");
});

test("recognition is biased with the real quantity vocabulary", async () => {
  const { getQuantityVocabulary } = await loadShoppingText();
  const vocabulary = getQuantityVocabulary();
  assert.ok(Array.isArray(vocabulary) && vocabulary.length >= 20);
  for (const word of ["كيلو", "طبق", "ونص", "تلاتة", "كرتونة", "اتنين", "meter", "bags"]) {
    assert.ok(vocabulary.includes(word), `vocabulary must contain ${word}`);
  }
  assert.match(voiceHookSource, /getQuantityVocabulary/);
  assert.doesNotMatch(voiceHookSource, /contextualStrings:\s*recognitionLanguages/);
  assert.match(
    extractionSource,
    /quantity[\s\S]{0,200}(digits|numeric|أرقام)/i,
    "the extraction prompt should steer spoken quantities toward digits"
  );
});
