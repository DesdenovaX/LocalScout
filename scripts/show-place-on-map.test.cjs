const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { deferred, tick } = require("./test-support.cjs");

function parse(file) {
  return ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function find(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => find(child, predicate));
}

const home = parse("src/screens/HomeScreen.tsx");
const details = parse("src/screens/PlaceDetailsScreen.tsx");
const map = parse("src/components/map/MapView.tsx");
const focusEffect = find(home, node => ts.isCallExpression(node) && node.expression.getText(home) === "useFocusEffect" && node.getText(home).includes("const focusPlaceId"));
assert.ok(focusEffect, "place requests must run when the map screen is focused");
const showAction = find(details, node => ts.isVariableDeclaration(node) && node.name.getText(details) === "showOnAppMap");
const cameraEffect = find(map, node => ts.isCallExpression(node) && node.expression.getText(map) === "useEffect" && node.arguments[0]?.getText(map).includes("cameraRef.current?.flyTo"));
const mapElement = find(map, node => ts.isJsxOpeningElement(node) && node.tagName.getText(map) === "MapLibreMap");
const loaded = mapElement.attributes.properties.find(node => node.name?.getText(map) === "onDidFinishLoadingMap").initializer.expression;
const declarations = ["cameraCenterLatitude", "cameraCenterLongitude", "cameraPaddingBottom", "cameraPaddingLeft", "cameraPaddingRight", "cameraPaddingTop", "hasCameraPadding"]
  .map(name => "const " + find(map, node => ts.isVariableDeclaration(node) && node.name.getText(map) === name).getText(map) + ";").join("\n");
const code = ts.transpileModule(`
const ${showAction.getText(details)};
exports.show = showOnAppMap;
exports.renderFocus = () => { ${focusEffect.getText(home)}; };
exports.loaded = ${loaded.getText(map)};
exports.renderCamera = () => { ${declarations} ${cameraEffect.getText(map)}; };
`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;

function harness(getPlaceAsync = async () => undefined) {
  let active = false;
  let focusDependencies;
  let cleanup;
  let cameraDependencies;
  let ready = true;
  let requestTime = 100;
  const moves = [];
  const context = {
    exports: {}, route: {params: {}}, place: undefined,
    query: "old search", exploreIndex: 1, focusedPlace: undefined,
    center: {latitude: 30, longitude: 31}, cameraCenter: undefined, cameraRequest: 0,
    handledFocusRequest: {current: undefined}, mapLoadRevision: 0,
    cameraPadding: undefined, followCenter: false,
    resolvedZoom: 15.85, resolvedPitch: 0, resolvedBearing: 0,
    getPlaceAsync,
    Date: {now: () => ++requestTime},
    navigation: {navigate: (name, options) => {
      assert.equal(name, "Tabs");
      assert.equal(options.screen, "MapTab");
      context.route.params = options.params;
    }},
    setQuery: value => {context.query = value;},
    setExploreIndex: value => {context.exploreIndex = value;},
    setFocusedPlace: value => {context.focusedPlace = value;},
    setCameraCenter: value => {context.center = value;},
    setCameraRequest: update => {context.cameraRequest = update(context.cameraRequest);},
    setMapLoadRevision: update => {context.mapLoadRevision = update(context.mapLoadRevision);},
    emitCurrentViewport: () => {},
    cameraRef: {current: {flyTo: options => {if (ready) moves.push(options);}}},
    useCallback: (callback, dependencies) => {callback.dependencies = dependencies; return callback;},
    useFocusEffect: callback => {
      if (active && (!focusDependencies || callback.dependencies.some((value, index) => !Object.is(value, focusDependencies[index])))) {
        cleanup?.();
        cleanup = callback();
        focusDependencies = callback.dependencies;
      }
    },
    useEffect: (callback, dependencies) => {
      if (!cameraDependencies || dependencies.some((value, index) => !Object.is(value, cameraDependencies[index]))) callback();
      cameraDependencies = dependencies;
    },
  };
  vm.runInNewContext(code, context);
  return {
    context, moves,
    show(place) {context.place = place; context.exports.show(); context.exports.renderFocus();},
    activate() {active = true; context.exports.renderFocus();},
    deactivate() {active = false; cleanup?.(); cleanup = undefined; focusDependencies = undefined;},
    camera() {context.exports.renderCamera();},
    ready(value) {ready = value;},
    loaded() {context.exports.loaded(); context.exports.renderCamera();},
  };
}

const first = {id: "first", location: {latitude: 30.123, longitude: 31.456}};
const second = {id: "second", location: {latitude: 29.75, longitude: 32.125}};

test("Show on Map carries the selected coordinates and moves only after the map tab is active", async () => {
  const h = harness(async () => first);
  h.show(first);
  assert.equal(h.context.route.params.focusLocation, first.location);
  assert.equal(h.context.cameraRequest, 0);
  h.activate();
  h.camera();
  assert.deepEqual(Array.from(h.moves.at(-1).center), [first.location.longitude, first.location.latitude]);
  assert.equal(h.context.query, "");
  assert.equal(h.context.exploreIndex, 0);
  await tick();
  assert.equal(h.context.focusedPlace, first);
});

test("pressing Show on Map again recenters the same place after panning, but ordinary tab revisits do not", () => {
  const h = harness();
  h.activate();
  h.show(first);
  h.camera();
  assert.equal(h.moves.length, 1);
  h.deactivate();
  h.activate();
  h.camera();
  assert.equal(h.moves.length, 1);
  h.deactivate();
  h.show(first);
  h.activate();
  h.camera();
  assert.equal(h.moves.length, 2);
});

test("a camera request sent before native map initialization is replayed after loading", () => {
  const h = harness();
  h.ready(false);
  h.activate();
  h.show(first);
  h.camera();
  assert.equal(h.moves.length, 0);
  h.ready(true);
  h.loaded();
  assert.equal(h.moves.length, 1);
  assert.deepEqual(Array.from(h.moves[0].center), [31.456, 30.123]);
});

test("a delayed old lookup cannot replace a newer place request or selection after leaving", async () => {
  const old = deferred();
  const latest = deferred();
  const h = harness(id => id === first.id ? old.promise : latest.promise);
  h.activate();
  h.show(first);
  h.show(second);
  h.camera();
  old.resolve(first);
  await tick();
  assert.equal(h.context.focusedPlace, undefined);
  assert.equal(h.context.center, second.location);
  h.deactivate();
  latest.resolve(second);
  await tick();
  assert.equal(h.context.focusedPlace, undefined);
});

test("known coordinates center the map even if the database lookup fails", async () => {
  const h = harness(async () => {throw Error("database unavailable");});
  h.activate();
  h.show(first);
  await tick();
  h.camera();
  assert.deepEqual(Array.from(h.moves.at(-1).center), [31.456, 30.123]);
});

test("older ID-only requests look up their location and canceled lookups remain retryable", async () => {
  const lookup = deferred();
  const h = harness(() => lookup.promise);
  h.context.route.params = {focusPlaceId: first.id, focusRequest: 1};
  h.activate();
  h.deactivate();
  lookup.resolve(first);
  await tick();
  assert.equal(h.context.cameraRequest, 0);
  h.activate();
  await tick();
  h.camera();
  assert.deepEqual(Array.from(h.moves.at(-1).center), [31.456, 30.123]);
});
