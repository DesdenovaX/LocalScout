const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");

test("Shopping tab owns list forms while the center action is only Add", () => {
  const nav = read("src/navigation/AppNavigator.tsx");
  const screen = read("src/screens/ShoppingListScreen.tsx");
  assert.match(screen, /sheetOpen/);
  assert.match(screen, /icon: "mic"/);
  assert.match(screen, /icon: "plus"/);
  assert.match(nav, /route\.name === "AddPlace"/);
});

test("empty shopping state provides a direct add-item CTA", () => {
  const screen = read("src/screens/ShoppingListScreen.tsx");
  assert.match(screen, /shopping\.addFirstItem|shopping\.addItem/);
  assert.match(screen, /setSheetOpen\(true\)/);
});

test("Save is disabled until a non-empty service name exists", () => {
  const screen = read("src/screens/ShoppingListScreen.tsx");
  assert.match(screen, /title=\{t\("common\.save"\)\}[\s\S]{0,220}disabled=\{!serviceName\.trim\(\)\}/);
});

function explorerControl(language, hasItems = false) {
  const source = ts.createSourceFile("ShoppingListScreen.tsx", read("src/screens/ShoppingListScreen.tsx"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const find = (node, predicate) => predicate(node) ? node : ts.forEachChild(node, child => find(child, predicate));
  const handler = find(source, node => ts.isVariableDeclaration(node) && node.name.getText(source) === "toggleExplorerMode");
  const control = find(source, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === "Switch" && node.getText(source).includes("shopping.explorerTitle"));
  const attribute = name => control.attributes.properties.find(node => node.name?.getText(source) === name)?.initializer?.expression?.getText(source);
  const messages = JSON.parse(read(`src/i18n/translations/${language}.json`));
  const alerts = [];
  const context = {
    exports: {}, hasAnyListItems: hasItems, explorerModeEnabled: false,
    t: key => { assert.ok(messages[key], `Missing ${language} translation: ${key}`); return messages[key]; },
    Alert: { alert: (...args) => alerts.push(args) },
    hasSeenExplorerModeIntro: () => true,
    setExplorerModeEnabled: enabled => { context.explorerModeEnabled = enabled; },
    enableExplorerMode: () => { context.enableCalls++; }, enableCalls: 0,
  };
  const code = `const ${handler.getText(source)}; exports.control = () => ({disabled: ${attribute("disabled") ?? "false"}, accessibilityState: ${attribute("accessibilityState")}, onValueChange: ${attribute("onValueChange")}});`;
  vm.runInNewContext(ts.transpileModule(code, {compilerOptions: {target: ts.ScriptTarget.ES2022}}).outputText, context);
  const press = enabled => {
    const props = context.exports.control();
    assert.equal(props.disabled, false, "Explorer switch must accept a tap when empty");
    assert.notEqual(props.accessibilityState.disabled, true);
    props.onValueChange(enabled);
  };
  return {context, alerts, messages, press};
}

for (const language of ["en", "ar"]) {
  test(`empty Explorer Mode shows a ${language} explanation and stays off without starting permission requests`, () => {
    const {context, alerts, messages, press} = explorerControl(language);
    press(true);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0][0], messages["shopping.explorerNeedsItemsTitle"]);
    assert.equal(alerts[0][1], messages["shopping.explorerNeedsItemsBody"]);
    assert.equal(alerts[0][2][0].text, messages["common.done"]);
    assert.equal(context.explorerModeEnabled, false);
    assert.equal(context.enableCalls, 0);
  });
}

test("Explorer Mode can proceed with items and can always be turned off", () => {
  const {context, alerts, press} = explorerControl("en", true);
  press(true);
  assert.equal(context.enableCalls, 1);
  assert.equal(alerts.length, 0);
  context.explorerModeEnabled = true;
  press(false);
  assert.equal(context.explorerModeEnabled, false);
});
