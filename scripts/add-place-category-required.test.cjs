const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { evaluate } = require("./test-support.cjs");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const screenSource = read("src/screens/AddPlaceScreen.tsx");
const placeForm = evaluate(read("src/services/placeForm.ts"), {});

test("a place cannot be saved without a category", () => {
  assert.equal(placeForm.getMissingPlaceField({ photoCount: 1, hasLocation: true, categoryCount: 0 }), "add.missingCategory");
  assert.equal(placeForm.getMissingPlaceField({ photoCount: 2, hasLocation: true, categoryCount: 3 }), undefined);
});

test("photo and location keep their precedence over the category", () => {
  assert.equal(placeForm.getMissingPlaceField({ photoCount: 0, hasLocation: true, categoryCount: 1 }), "add.missingPhoto");
  assert.equal(placeForm.getMissingPlaceField({ photoCount: 1, hasLocation: false, categoryCount: 1 }), "add.missingLocation");
  assert.equal(placeForm.getMissingPlaceField({ photoCount: 0, hasLocation: false, categoryCount: 0 }), "add.missingPhoto");
});

test("save() is gated on the rule before anything is persisted", () => {
  const saveBody = screenSource.slice(screenSource.indexOf("const save = async () => {"));
  const gate = saveBody.indexOf("getMissingPlaceField(");
  const persist = saveBody.indexOf("await addPlace(payload)");
  const update = saveBody.indexOf("await updatePlace(editing.id, payload)");
  assert.ok(gate > -1, "save() must consult getMissingPlaceField");
  assert.ok(gate < persist, "the gate must run before addPlace()");
  assert.ok(gate < update, "the gate must run before updatePlace()");
  assert.match(saveBody, /setFormStatus\(t\(missingField\)\)/);
  // The form must not be cleared while it is still incomplete.
  assert.ok(gate < saveBody.indexOf("finishAddFlow()"), "the gate must run before the flow finishes");
});

test("the required category is surfaced in both languages", () => {
  const en = require("../src/i18n/translations/en.json");
  const ar = require("../src/i18n/translations/ar.json");
  for (const dict of [en, ar]) {
    assert.equal(typeof dict["add.missingCategory"], "string");
    assert.equal(typeof dict["add.categoryRequired"], "string");
    assert.ok(dict["add.missingCategory"].length > 0);
  }
});

test("the category section marks itself as required until a category is set", () => {
  assert.match(screenSource, /testID="categoryRequiredMarker"/);
  assert.match(screenSource, /\{categories\.length === 0 \?/);
});
