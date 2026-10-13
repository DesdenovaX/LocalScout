const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/components/map/pinSizing.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const sizing = {};
new Function("exports", outputText)(sizing);

test("place symbols shrink when zoomed out and stay within map-friendly limits", () => {
  const low = sizing.getPlacePinDiameter(6);
  const normal = sizing.getPlacePinDiameter(15.85);
  const high = sizing.getPlacePinDiameter(20);
  assert.ok(low < normal && normal < high);
  assert.ok(low >= 19);
  assert.ok(high <= 31);
});

test("cluster badges grow moderately without becoming large map obstacles", () => {
  const low = sizing.getClusterPinHeight(3);
  const normal = sizing.getClusterPinHeight(15.5);
  assert.ok(low < normal);
  assert.ok(low >= 26);
  assert.ok(normal <= 34);
});
