const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("map never renders blank: clustering stays on until marker count is safe", () => {
  const source = read("src/components/map/MapView.tsx");

  // The cap branch must never return an empty marker set while native layers
  // are hidden; either keep clustering or render the capped set.
  assert.doesNotMatch(
    source,
    /features\.length <= MAX_RENDERED_PLACE_MARKERS \? placesGeoJson\.features : \[\]/,
    "over-cap unclustered zoom must not produce an empty map"
  );
  assert.match(
    source,
    /places\.length > MAX_RENDERED_PLACE_MARKERS|features\.length > MAX_RENDERED_PLACE_MARKERS/,
    "clustering must remain active when the loaded set exceeds the render cap"
  );
});

test("voice hook stops the recognizer on unmount and guards start races", () => {
  const source = read("src/hooks/useVoiceInput.ts");

  assert.match(
    source,
    /ExpoSpeechRecognitionModule\.stop\(\)/,
    "cleanup must stop the native recognizer"
  );
  assert.match(
    source,
    /startToken|startSequence|sessionToken|generation/,
    "start() must re-check a token after awaits so cancel/unmount cannot resurrect it"
  );
});

test("PlaceDetails clears its debounced private save on unmount", () => {
  const source = read("src/screens/PlaceDetailsScreen.tsx");
  assert.match(
    source,
    /clearTimeout\(privateSaveTimeout|clearTimeout\(privateSaveTimer/,
    "unmount cleanup must clear the debounce timer"
  );
});

test("AddPlace commits photo dimensions only for the currently reviewed photo", () => {
  const source = read("src/screens/AddPlaceScreen.tsx");
  assert.match(
    source,
    /reviewImageUri|currentReviewUri|requestedUri/,
    "getImageSize effect must verify the URI is still current before committing size"
  );
});

test("SearchResults computes each distance once and sorts on the cached value", () => {
  const source = read("src/screens/SearchResultsScreen.tsx");
  const sortBlock = source.slice(source.indexOf("sorted"), source.indexOf("sorted") + 900);
  assert.doesNotMatch(
    sortBlock,
    /distanceMeters\(location, [ab]\.location\)/,
    "comparator must not recompute distances"
  );
  assert.match(source, /distance: distanceMeters|distance = distanceMeters/, "distance computed once into a cached field");
});

test("DirectoryScreen reloads on semantic or places-identity change", () => {
  const source = read("src/screens/DirectoryScreen.tsx");
  const effectBlock = source.slice(source.indexOf("const directorySignature"), source.indexOf("const categoryEntries = useMemo("));
  // Assignment edits can change directory entries without changing counts, so
  // the effect intentionally observes the places snapshot identity as well as
  // the semantic signature (review-regression state, f590260).
  assert.match(
    effectBlock,
    /\[directorySignature, i18n\.language, places\]/,
    "effect deps must include directorySignature, language, and places identity"
  );
});
