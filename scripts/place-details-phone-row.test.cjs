const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "src/screens/PlaceDetailsScreen.tsx"), "utf8");

test("each phone row claims the full content width", () => {
  // The shell lives in a row+wrap container; without a width it collapses to
  // its content and the number disappears inside a tall empty card.
  const shell = source.slice(source.indexOf("phoneRowShell: {"), source.indexOf("categoryPill: {"));
  assert.match(shell, /width: "100%"/, "the phone row shell must span the row");
  assert.match(shell, /position: "relative"/, "the shell keeps its stacking context");
});

test("the phone number is rendered on a single line", () => {
  const row = source.slice(source.indexOf("styles.phoneActionRow"), source.indexOf("styles.ratingPanel"));
  const text = row.slice(row.indexOf("{displayNumber}") - 400, row.indexOf("{displayNumber}") + 40);
  assert.match(text, /numberOfLines=\{1\}/, "a phone number must not wrap into the row height");
  // The number must remain the flexible element of the row.
  assert.match(text, /flex: 1/);
});

test("the action row keeps the call and whatsapp controls", () => {
  const row = source.slice(source.indexOf("styles.actionWrap"), source.indexOf("styles.sectionTitle"));
  assert.match(row, /openTelUrl\(/);
  assert.match(row, /openWhatsAppNumber\(/);
  assert.match(row, /canUseWhatsAppNumber\(/);
});
