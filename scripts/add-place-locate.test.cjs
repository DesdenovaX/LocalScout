const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const { deferred, functions } = require("./test-support.cjs");

function parse(file) {
  return ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function find(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => find(child, predicate));
}
const add = parse("src/screens/AddPlaceScreen.tsx");
const map = parse("src/components/map/MapView.tsx");
const local = name => find(add, n => ts.isVariableDeclaration(n) && n.name.getText(add) === name).getText(add);
const mini = find(add, n => ts.isJsxSelfClosingElement(n) && n.tagName.getText(add) === "LocalScoutMap");
const bindings = ["center", "cameraCenter", "cameraRequest"].map(name => {
  const attribute = mini.attributes.properties.find(n => n.name?.getText(add) === name);
  return `${name}: ${attribute?.initializer?.expression?.getText(add) ?? "undefined"}`;
}).join(",");
const cameraDeclarations = ["cameraCenterLatitude", "cameraCenterLongitude", "cameraPaddingBottom", "cameraPaddingLeft", "cameraPaddingRight", "cameraPaddingTop", "hasCameraPadding"]
  .map(name => "const " + find(map, n => ts.isVariableDeclaration(n) && n.name.getText(map) === name).getText(map) + ";").join("\n");
const cameraEffect = find(map, n => ts.isCallExpression(n) && n.expression.getText(map) === "useEffect" && n.arguments[0]?.getText(map).includes("cameraRef.current?.flyTo"));
const code = ts.transpileModule(`
const ${local("focusMapLocation")};
const ${local("locateMe")};
exports.locateMe = locateMe;
exports.focus = focusMapLocation;
exports.props = () => ({${bindings}});
exports.camera = ({center, cameraCenter, cameraRequest}) => {
  ${cameraDeclarations}
  ${cameraEffect.getText(map)};
};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;

function harness(getLocation) {
  const moves = [];
  let lastDependencies;
  const context = {
    exports: {}, location: undefined, mapCameraTarget: undefined, draftGeneration: {current: 0},
    status: "", locating: false, cameraPadding: undefined, followCenter: false, mapLoadRevision: 0,
    resolvedZoom: 16.9, resolvedPitch: 0, resolvedBearing: 0,
    useCallback: callback => callback,
    getCurrentLocation: getLocation,
    setLocation: value => { context.location = value; },
    setMapCameraTarget: update => { context.mapCameraTarget = update(context.mapCameraTarget); },
    setLocationStatus: value => { context.status = value; },
    setLocating: value => { context.locating = value; },
    t: key => key,
    cameraRef: {current: {flyTo: options => moves.push(options)}},
    useEffect: (callback, dependencies) => {
      if (!lastDependencies || dependencies.some((value, index) => !Object.is(value, lastDependencies[index]))) callback();
      lastDependencies = dependencies;
    },
  };
  vm.runInNewContext(code, context);
  const render = () => context.exports.camera(context.exports.props());
  return {context, moves, render, locate: context.exports.locateMe, focus: context.exports.focus};
}

test("locate moves the camera on first fix and repeated taps after panning at unchanged GPS coordinates", async () => {
  const point = {latitude: 30.09, longitude: 31.28};
  const h = harness(async () => point);
  h.render();
  assert.equal(h.moves.length, 0);
  for (let press = 1; press <= 2; press++) {
    await h.locate();
    h.render();
    assert.equal(h.moves.length, press);
    assert.deepEqual(Array.from(h.moves.at(-1).center), [point.longitude, point.latitude]);
    assert.equal(h.context.location, point);
    assert.equal(h.context.locating, false);
  }
});

test("manually placing a different pin does not recenter the camera", () => {
  const h = harness(async () => undefined);
  h.focus({latitude: 30.09, longitude: 31.28});
  h.render();
  h.context.setLocation({latitude: 30.091, longitude: 31.282});
  h.render();
  assert.equal(h.moves.length, 1);
  assert.equal(h.context.location.longitude, 31.282);
});

test("the locate action requests high accuracy so GPS can supply a fix without a network position", async () => {
  let requestedAccuracy;
  const {getCurrentLocation} = functions("src/services/location.ts", ["getCurrentLocation", "toPlaceLocation", "withTimeout"], {
    requestForegroundLocation: async () => ({granted: true}),
    Location: {
      Accuracy: {Balanced: 3, High: 4},
      getCurrentPositionAsync: async options => {
        requestedAccuracy = options.accuracy;
        return {coords: {latitude: 30.09, longitude: 31.28}};
      },
      getLastKnownPositionAsync: async () => undefined,
    },
  });
  const h = harness(getCurrentLocation);
  await h.locate();
  h.render();
  assert.equal(requestedAccuracy, 4);
  assert.equal(h.moves.length, 1);
});

test("missing permission or GPS fix and rejected location requests give feedback without moving the pin", async () => {
  for (const getLocation of [async () => undefined, async () => {throw Error("location disabled");}]) {
    const h = harness(getLocation);
    const original = {latitude: 30.09, longitude: 31.28};
    h.context.location = original;
    await h.locate();
    h.render();
    assert.equal(h.context.location, original);
    assert.equal(h.moves.length, 0);
    assert.equal(h.context.status, "add.locationUnavailable");
    assert.equal(h.context.locating, false);
  }
});

test("a late location result cannot change a closed or replaced draft", async () => {
  const result = deferred();
  const h = harness(() => result.promise);
  const pending = h.locate();
  h.context.draftGeneration.current++;
  result.resolve({latitude: 30.09, longitude: 31.28});
  await pending;
  h.render();
  assert.equal(h.context.location, undefined);
  assert.equal(h.context.mapCameraTarget, undefined);
  assert.equal(h.moves.length, 0);
});
