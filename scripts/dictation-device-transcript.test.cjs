const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluate } = require("./test-support.cjs");
const fs = require("node:fs");

// The exact accumulated transcript captured from the device log (18:10 session):
// the user dictated three items separated by pauses, and the recognizer never
// emitted a single final result.
const DEVICE_TRANSCRIPT = "10 كيلو لحمه 20 كيلو بطاطس 10 كيلو لحمه";

const text = evaluate(fs.readFileSync("src/services/shoppingText.ts", "utf8"), {});
// Plain JSON keeps the assertions realm-agnostic: the sandbox returns its own
// realm's objects, which deepStrictEqual would compare by prototype.
const json = (value) => JSON.parse(JSON.stringify(value));

test("device transcript renders three complete lines, each with quantity and name", () => {
  const lines = json(text.formatDictationPreview(DEVICE_TRANSCRIPT));
  assert.equal(lines.length, 3, `expected 3 lines, got ${JSON.stringify(lines)}`);
  assert.deepEqual(
    lines.map((l) => l.name),
    ["لحمه", "بطاطس", "لحمه"]
  );
  assert.deepEqual(
    lines.map((l) => l.quantity),
    ["10 KG", "20 KG", "10 KG"]
  );
});

test("no line is left with a quantity but no name", () => {
  for (const line of json(text.formatDictationPreview(DEVICE_TRANSCRIPT))) {
    assert.ok(line.name && line.name.length > 0, `orphaned quantity: ${JSON.stringify(line)}`);
  }
});
