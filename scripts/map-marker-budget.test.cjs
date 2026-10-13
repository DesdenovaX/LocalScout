const assert = require("node:assert/strict");
const test = require("node:test");
const { functions } = require("./test-support.cjs");

const api = functions("src/components/map/MapView.tsx", ["buildClusteredPlaceFeatures", "groupProjectedPlaces", "placeToFeature"], {
  INITIAL_PLACE_MARKER_LIMIT: 200,
  MAX_RENDERED_PLACE_MARKERS: 800,
  getClusterCollisionDistance: () => 32,
  projectToScreenPixels: (longitude, latitude) => ({ x: longitude, y: latitude }),
  formatClusterCount: String,
});

function makePlaces(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: String(i),
    name: `Place ${i}`,
    categories: ["Store"],
    location: { longitude: (i % 40) * 10, latitude: Math.floor(i / 40) * 10 },
  }));
}

test("map limits its first frame while waiting for viewport bounds", () => {
  const features = api.buildClusteredPlaceFeatures(makePlaces(1200), { layout: { width: 400, height: 800 }, zoom: 15 });
  assert.equal(features.length, 200);
});

test("map clusters every visible place within the native marker budget", () => {
  const places = makePlaces(1200);
  const features = api.buildClusteredPlaceFeatures(places, {
    bounds: { west: 0, south: 0, east: 400, north: 800 },
    layout: { width: 400, height: 800 },
    zoom: 15,
  });
  assert.ok(features.length <= 800);
  assert.equal(features.reduce((sum, feature) => sum + (feature.properties.count ?? 1), 0), places.length);
});

test("dense map data groups without creating thousands of markers", () => {
  const places = makePlaces(10000).map((place) => ({ ...place, location: { longitude: 100, latitude: 100 } }));
  const features = api.buildClusteredPlaceFeatures(places, {
    bounds: { west: 0, south: 0, east: 400, north: 800 },
    layout: { width: 400, height: 800 },
    zoom: 15,
  });
  assert.equal(features.length, 1);
  assert.equal(features[0].properties.count, places.length);
});
