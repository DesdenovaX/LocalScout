const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { fragment, functions } = require("./test-support.cjs");

// Exercise the real library's null filtering and key generation. Filtering a
// conditional heading changes positional keys and can reuse a frozen-ID layer.
const { cloneReactChildrenWithProps } = functions(
  "node_modules/@maplibre/maplibre-react-native/src/utils/index.ts",
  ["cloneReactChildrenWithProps"],
  { Children: React.Children, cloneElement: React.cloneElement }
);
const compiled = ts.transpileModule(
  fragment("src/components/map/MapView.tsx", "SelfLocationIndicator") +
    "\nexports.render = SelfLocationIndicator;",
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }
).outputText;

function createLocationRenderer() {
  let position;
  const context = {
    exports: {}, require,
    UserLocation: () => null,
    Layer: () => null,
    useCurrentPosition: () => position,
  };
  vm.runInNewContext(compiled, context);
  const mounted = new Map();
  return (nextPosition) => {
    position = nextPosition;
    const children = cloneReactChildrenWithProps(context.exports.render().props.children, { source: "mlrn-user-location" });
    const nextMounted = new Map();
    for (const child of children) {
      let frozenId = mounted.get(child.key);
      const { useFrozenId: evaluateFrozenId } = functions(
        "node_modules/@maplibre/maplibre-react-native/src/hooks/useFrozenId.ts",
        ["useFrozenId"],
        { useState: (id) => [frozenId ??= id] }
      );
      assert.equal(evaluateFrozenId(child.props.id), child.props.id);
      nextMounted.set(child.key, frozenId);
    }
    mounted.clear();
    for (const [key, id] of nextMounted) mounted.set(key, id);
    return children;
  };
}

test("first GPS heading, changed heading and lost heading preserve mounted layer IDs", () => {
  const render = createLocationRenderer();
  for (const heading of [undefined, -1, 0, 90, 359, NaN, 180, undefined]) {
    const layers = render({ coords: { heading } });
    const ids = layers.map((layer) => layer.props.id);
    assert.ok(ids.includes("self-location-outline"));
    assert.ok(ids.includes("self-location-dot"));
    assert.equal(ids.includes("self-location-heading"), Number.isFinite(heading) && heading >= 0);
  }
});

test("position loss and reacquisition do not change the identity of existing layers", () => {
  const render = createLocationRenderer();
  render(undefined);
  render({ coords: { heading: 45 } });
  render(undefined);
  render({ coords: { heading: 270 } });
});
