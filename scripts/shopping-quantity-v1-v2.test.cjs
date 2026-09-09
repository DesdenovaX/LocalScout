const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");

const root = process.cwd();
const source = fs.readFileSync(path.join(root, "src/services/shoppingText.ts"), "utf8");

async function loadShoppingText() {
  const stripped = stripTypeScriptTypes(source, { mode: "transform" });
  return import(`data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`);
}

test("Egyptian spoken number variants normalize before and after the unit", async () => {
  const { cleanShoppingQuantity, splitShoppingQuantity } = await loadShoppingText();
  const cases = [
    ["تلاتة كيلو ونص", "3.5 KG"],
    ["تلاته كيلو و نصف", "3.5 KG"],
    ["تمانية متر", "8 m"],
    ["تمانيه متر", "8 m"],
    ["تمانية متر ونص", "8.5 m"],
  ];
  for (const [input, expected] of cases) {
    assert.equal(cleanShoppingQuantity(input), expected, input);
    const parsed = splitShoppingQuantity(`${input} سكر`);
    assert.equal(parsed.quantity, expected, `${input} split quantity`);
    assert.equal(parsed.name, "سكر", `${input} preserves the item name`);
  }
});

test("English standalone fractions do not become whole-plus-fraction", async () => {
  const { cleanShoppingQuantity, splitShoppingQuantity } = await loadShoppingText();
  const cases = [
    ["one half kg", "0.5 KG"],
    ["one quarter kg", "0.25 KG"],
    ["one and a half kg", "1.5 KG"],
    ["two and a half kg", "2.5 KG"],
  ];
  for (const [input, expected] of cases) {
    assert.equal(cleanShoppingQuantity(input), expected, input);
    assert.equal(splitShoppingQuantity(`rice ${input}`).quantity, expected, `${input} in an item phrase`);
  }
});

test("Arabic fraction forms remain unchanged while English syntax is disambiguated", async () => {
  const { cleanShoppingQuantity } = await loadShoppingText();
  assert.equal(cleanShoppingQuantity("نص كيلو"), "0.5 KG");
  assert.equal(cleanShoppingQuantity("ربع كيلو"), "0.25 KG");
  assert.equal(cleanShoppingQuantity("كيلو ونص"), "1.5 KG");
  assert.equal(cleanShoppingQuantity("اتنين كيلو ونص"), "2.5 KG");
});
