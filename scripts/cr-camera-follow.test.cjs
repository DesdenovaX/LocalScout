const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-20: map follows center changes when no explicit camera request is used", () => {
  const source = read("src/components/map/MapView.tsx");

  // A followCenter option must exist so callers without cameraRequest can
  // still react to async-arriving centers.
  assert.match(
    source,
    /followCenter\??: boolean/,
    "MapView must expose a followCenter option"
  );

  // The camera effect must be reachable via followCenter (not gated solely
  // on cameraRequest being defined).
  const effectIdx = source.indexOf("useEffect(() => {", source.indexOf("flyTo") - 800);
  const effect = source.slice(effectIdx, effectIdx + 900);
  assert.match(
    effect,
    /cameraRequest !== undefined \|\| followCenter/,
    "effect condition must allow followCenter-driven updates"
  );
  assert.match(effect, /flyTo/, "effect must drive the camera");

  // SearchResults must opt in (its center arrives asynchronously after mount).
  const search = read("src/screens/SearchResultsScreen.tsx");
  assert.match(
    search,
    /followCenter/,
    "SearchResults map must opt into followCenter"
  );
  // The add-place mini map keeps user-driven behavior: it must NOT opt in.
  const addPlace = read("src/screens/AddPlaceScreen.tsx");
  const miniMap = addPlace.slice(addPlace.indexOf("<LocalScoutMap"), addPlace.indexOf("</LocalScoutMap>"));
  assert.doesNotMatch(
    miniMap,
    /followCenter/,
    "the mini map must not auto-recenter on user gestures"
  );
});
