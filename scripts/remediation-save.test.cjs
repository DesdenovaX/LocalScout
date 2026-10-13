const fs = require("node:fs");
const ts = require("typescript");
const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluate, deferred } = require("./test-support.cjs");
function saveHandler(file, globals) {
  const tree = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  let init;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === "save") init = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert.ok(init);
  return evaluate("exports.save=" + init.getText(tree), globals).save;
}
test("manual shopping save commits once even when the same handler fires twice before rerender", async () => {
  let writes = 0;
  const guard = { current: false };
  const save = saveHandler("src/screens/ShoppingListScreen.tsx", {
    Keyboard: { dismiss() {} },
    saveDraftsInFlight: guard,
    serviceName: "milk",
    quantity: "",
    splitShoppingQuantity: () => ({ name: "milk" }),
    cleanShoppingQuantity: () => "",
    getBestShoppingCategory: () => "",
    linkedKeyword: "",
    activeListId: "L",
    useShoppingListStore: { getState: () => ({ activeListId: "L" }) },
    editingItem: null,
    priority: "low",
    dueDate: undefined,
    activeList: { notificationsEnabled: false },
    addItem: () => {
      writes++;
      return {};
    },
    translateShoppingItemName: () => new Promise(() => {}),
    resetForm: () => {
      guard.current = false;
    },
    setSheetOpen: () => {},
    Alert: { alert: () => assert.fail("unexpected save failure") },
    t: (k) => k,
  });
  await save();
  await save();
  assert.equal(writes, 1);
});
test("place save guard rejects same-render reentry while location is pending", async () => {
  let requests = 0;
  const location = deferred();
  const save = saveHandler("src/screens/AddPlaceScreen.tsx", {
    Keyboard: { dismiss() {} },
    saving: false,
    saveInFlight: { current: false },
    photos: ["photo"],
    manualEntry: false, placeName: "", photoProofs: [],
    photoExtractionsInFlight:{current:0},photoRetryInFlight:{current:false},identityReviews:[],
    location: { latitude: 1, longitude: 2 },
    // The place form now requires a category, so the fixture supplies one and
    // the real gate (the save must still reach the enrichment step).
    categories: ["restaurant"],
    keywordInput: "",
    getMissingPlaceField: evaluate(fs.readFileSync("src/services/placeForm.ts", "utf8"), {}).getMissingPlaceField,
    draftGeneration: { current: 0 },
    getDataGeneration: () => 0,
    isDataGenerationCurrent: () => false,
    setSaving: () => {},
    setFormStatus: () => {},
    withSaveTimeout: (p) => p,
    enrichLocationCountry: () => {
      requests++;
      return location.promise;
    },
    t: (k) => k,
  });
  const first = save();
  await save();
  assert.equal(requests, 1);
  location.resolve({});
  await first;
});

test("place save is refused while the category is missing", async () => {
  const statuses = [];
  let requests = 0;
  const save = saveHandler("src/screens/AddPlaceScreen.tsx", {
    Keyboard: { dismiss() {} },
    saving: false,
    saveInFlight: { current: false },
    photos: ["photo"],
    manualEntry: false, placeName: "", photoProofs: [],
    photoExtractionsInFlight:{current:0},photoRetryInFlight:{current:false},identityReviews:[],
    location: { latitude: 1, longitude: 2 },
    categories: [],
    keywordInput: "",
    getMissingPlaceField: evaluate(fs.readFileSync("src/services/placeForm.ts", "utf8"), {}).getMissingPlaceField,
    draftGeneration: { current: 0 },
    getDataGeneration: () => 0,
    isDataGenerationCurrent: () => true,
    setSaving: () => {},
    setFormStatus: (status) => statuses.push(status),
    withSaveTimeout: (p) => p,
    enrichLocationCountry: () => {
      requests++;
      return {};
    },
    t: (k) => k,
  });
  await save();
  assert.equal(statuses.pop(), "add.missingCategory");
  assert.equal(requests, 0, "an incomplete form must not start the save");
});
