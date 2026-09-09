const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-27: map does not hide provider attribution", () => {
  const source = read("src/components/map/MapView.tsx");
  // MapLibre renders the style's attribution by default; the map must not
  // explicitly disable it. OSM tile policy requires visible attribution.
  assert.doesNotMatch(
    source,
    /attribution=\{[^}]*false[^}]*\}/,
    "MapView must not set attribution={false}"
  );
  // Each map style must declare its provider attribution string.
  const styles = read("src/services/mapStyles.ts");
  assert.match(
    styles,
    /© OpenStreetMap contributors/,
    "OSM style must carry attribution"
  );
});
