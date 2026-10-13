const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { DatabaseSync } = require("node:sqlite");
const { functions, evaluate } = require("./test-support.cjs");

function load(file, overrides = {}, cache = new Map()) {
  const absolute = path.resolve(file);
  if (cache.has(absolute)) return cache.get(absolute);
  const module = {exports: {}};
  cache.set(absolute, module.exports);
  const context = {
    module, exports: module.exports,
    require(name) {
      if (Object.hasOwn(overrides, name)) return overrides[name];
      if (name.startsWith(".")) return load(path.resolve(path.dirname(absolute), name + ".ts"), overrides, cache);
      throw Error("Unexpected dependency: " + name);
    },
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText, context);
  return module.exports;
}
const priority = load("src/services/shoppingPriority.ts");
const pipeline = load("src/services/shoppingItemPipeline.ts");

function voiceFixture(response = '{"items":[]}', fail = false) {
  let request;
  const api = load("src/services/voiceExtraction.ts", {
    "@google/genai": {Type: {OBJECT: "object", ARRAY: "array", STRING: "string"}},
    "./aiSettings": {hasGemmaApiKey: async () => true},
    "./aiClient": {generateAiContent: async options => {request = options; if (fail) throw Error("offline"); return response;}},
    "./fuzzyMatch": {getFuzzySuggestions: () => []},
  });
  return {extract: api.extractShoppingItems, request: () => request};
}

test("English and Arabic urgency phrases become High and are removed from item names", () => {
  for (const [text, name] of [
    ["important milk", "Milk"], ["milk urgent", "Milk"], ["ASAP rice", "Rice"],
    ["bread as soon as possible", "Bread"], ["high priority eggs", "Eggs"],
    ["ضروري لبن", "لبن"], ["سكر مهم", "سكر"], ["عاجل دواء", "دواء"],
    ["مهمة قهوة", "قهوة"], ["ضرورى عيش", "عيش"], ["مُهِمّ ملح", "ملح"],
    ["دواء بأسرع وقت", "دواء"], ["مهم جدا لبن", "لبن"], ["milk important'", "Milk"],
  ]) {
    const item = pipeline.normalizeVoiceShoppingDraft({serviceName: text});
    assert.equal(item.priority, "high", text);
    assert.equal(item.serviceName, name, text);
  }
});

test("plain items, word substrings, and negated urgency remain Normal", () => {
  for (const text of ["milk", "سكر", "importantance", "surgeon", "milk not urgent", "not important rice", "مش ضروري لبن", "سكر غير مهم", "not very important bread"]) {
    assert.equal(priority.parseVoicePriority(text).priority, "normal", text);
  }
  assert.equal(pipeline.normalizeVoiceShoppingDraft({serviceName: "مش ضروري لبن"}).serviceName, "لبن");
});

test("urgency stripping preserves fractional quantities and manually selected/extracted High", () => {
  for (const [text, amount, name] of [["ضروري اتنين كيلو ونص سكر", "2.5 KG", "سكر"], ["urgent one half kg rice", "0.5 KG", "Rice"]]) {
    const item = pipeline.normalizeVoiceShoppingDraft({serviceName: text});
    assert.equal(item.quantity, amount);
    assert.equal(item.serviceName, name);
    assert.equal(item.priority, "high");
  }
  assert.equal(pipeline.normalizeVoiceShoppingDraft({serviceName: "milk", priority: "high"}).priority, "high");
});

test("AI removing urgency words still preserves per-item priority from the transcript", async () => {
  const h = voiceFixture('{"items":[{"serviceName":"milk"},{"serviceName":"bread"}]}');
  const items = await h.extract("urgent milk and bread");
  assert.equal(items[0].priority, "high");
  assert.equal(items[1].priority, "normal");
  assert.equal(h.request().config.responseSchema.properties.items.items.required.includes("priority"), true);
});

test("AI cannot mark a plain transcript High without spoken urgency", async () => {
  const h = voiceFixture('{"items":[{"serviceName":"milk","priority":"high"}]}');
  assert.equal((await h.extract("milk"))[0].priority, "normal");
});

test("negated urgency for one item stays Normal even when another item is urgent and AI suggests High for both", async () => {
  const h = voiceFixture('{"items":[{"serviceName":"milk","priority":"high"},{"serviceName":"bread","priority":"high"}]}');
  const items = await h.extract("milk not urgent, important bread");
  assert.equal(items[0].priority, "normal");
  assert.equal(items[1].priority, "high");
});

test("provider failure and malformed output preserve per-item Arabic urgency and quantities", async () => {
  for (const h of [voiceFixture("{invalid"), voiceFixture("", true)]) {
    const items = await h.extract("ضروري اتنين كيلو ونص سكر ولبن");
    assert.equal(items.length, 2);
    assert.equal(items[0].serviceName, "سكر");
    assert.equal(items[0].quantity, "2.5 KG");
    assert.equal(items[0].priority, "high");
    assert.equal(items[1].serviceName, "لبن");
    assert.equal(items[1].priority, "normal");
  }
});

test("duplicate names preserve the higher spoken priority and decimal amounts remain intact", async () => {
  const h = voiceFixture("", true);
  const items = await h.extract("2.5 kg milk, urgent milk");
  assert.equal(items.length, 1);
  assert.equal(items[0].quantity, "2.5 KG");
  assert.equal(items[0].priority, "high");
});

function find(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => find(child, predicate));
}
const screenFile = "src/screens/ShoppingListScreen.tsx";
const screen = ts.createSourceFile(screenFile, fs.readFileSync(screenFile, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function screenVoiceFixture() {
  const state = {drafts: [], priority: "high"};
  const declaration = find(screen, node => ts.isVariableDeclaration(node) && node.name.getText(screen) === "handleVoiceResult");
  const handle = evaluate("exports.handle=" + declaration.initializer.getText(screen), {
    useCallback: callback => callback,
    normalizeVoiceShoppingDraft: pipeline.normalizeVoiceShoppingDraft,
    setVoiceProcessing: () => {}, setVoiceStatus: () => {}, t: key => key,
    setServiceName: value => {state.name = value;}, setQuantity: value => {state.quantity = value;},
    setPriority: value => {state.priority = value;}, setLinkedKeyword: () => {},
    getBestShoppingCategory: () => undefined,
    setVoiceModalOpen: () => {}, setSheetOpen: () => {}, resetForm: () => {},
    saveDraftsInFlight: {current: false},
    saveDrafts: async drafts => {state.drafts = drafts; return drafts;},
  }).handle;
  return {state, handle};
}

test("single-item voice review overrides a stale selected High with Normal, then honors urgency", async () => {
  const h = screenVoiceFixture();
  await h.handle([{serviceName: "milk"}], "milk", () => true);
  assert.equal(h.state.priority, "normal");
  await h.handle([{serviceName: "important milk"}], "important milk", () => true);
  assert.equal(h.state.priority, "high");
  assert.equal(h.state.name, "Milk");
});

test("multi-item voice save keeps each item's own priority independent of the form selection", async () => {
  const h = screenVoiceFixture();
  await h.handle([{serviceName: "urgent milk"}, {serviceName: "bread"}], "urgent milk and bread", () => true);
  assert.deepEqual(Array.from(h.state.drafts, item => item.priority), ["high", "normal"]);
});

test("SQLite migrates legacy Low/Medium to Normal while preserving records and High", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const {APP_DATA_SCHEMA_SQL} = functions("src/services/appDatabase.ts", ["APP_DATA_SCHEMA_SQL"]);
    db.exec(APP_DATA_SCHEMA_SQL);
    db.prepare("INSERT INTO shopping_lists VALUES ('L','List',1,'created','updated')").run();
    for (const value of ["low", "medium", "high", "normal"]) {
      db.prepare("INSERT INTO shopping_items VALUES (?, 'L', 'Milk', '2 KG', NULL, 0, 1, ?, NULL, 0, 'created', 'updated')").run(value, value);
    }
    db.exec(APP_DATA_SCHEMA_SQL);
    assert.deepEqual(db.prepare("SELECT priority FROM shopping_items ORDER BY id").all().map(row => row.priority), ["high", "normal", "normal", "normal"]);
    assert.equal(db.prepare("SELECT count(*) AS total FROM shopping_items WHERE quantity='2 KG'").get().total, 4);
    const {rowToShoppingItem} = functions("src/services/appDatabase.ts", ["rowToShoppingItem"]);
    assert.equal(rowToShoppingItem({priority: "low"}).priority, "normal");
    assert.equal(rowToShoppingItem({priority: "high"}).priority, "high");
  } finally {db.close();}
});

test("bell icons themselves use the red/green priority color with no separate dot", () => {
  const colorDecl = find(screen, node => ts.isVariableDeclaration(node) && node.name.getText(screen) === "getPriorityColor");
  const getPriorityColor = evaluate("exports.color=" + colorDecl.initializer.getText(screen), {
    useCallback: callback => callback, colors: {danger: "red", success: "green"},
  }).color;
  const itemBells = [];
  function visit(node) {
    if (ts.isJsxSelfClosingElement(node) && ["BellRing", "BellOff"].includes(node.tagName.getText(screen))) {
      const color = node.attributes.properties.find(attribute => attribute.name?.getText(screen) === "color")?.initializer?.expression;
      if (color?.getText(screen).includes("item.priority")) itemBells.push(color.getText(screen));
    }
    ts.forEachChild(node, visit);
  }
  visit(screen);
  assert.equal(itemBells.length, 2);
  for (const expression of itemBells) {
    for (const [value, expected] of [["normal", "green"], ["high", "red"]]) {
      assert.equal(evaluate("exports.result=" + expression, {getPriorityColor, item: {priority: value}}).result, expected);
    }
  }
  assert.equal(screen.getText().includes("itemPriorityBadge"), false);
  for (const locale of ["en", "ar"]) {
    const data = JSON.parse(fs.readFileSync(`src/i18n/translations/${locale}.json`, "utf8"));
    assert.ok(data["shopping.priority.normal"]);
    assert.ok(data["shopping.priority.high"]);
    assert.equal(data["shopping.priority.low"], undefined);
    assert.equal(data["shopping.priority.medium"], undefined);
  }
});
