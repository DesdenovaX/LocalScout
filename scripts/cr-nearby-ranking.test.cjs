const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-17: nearby query ranks by distance before applying the caller limit", () => {
  const source = read("src/services/placeDatabase.ts");
  const fn = source.slice(
    source.indexOf("export async function loadNearbyPlacesFromDatabase"),
    source.indexOf("export function prepareDraftForDatabase") !== -1
      ? source.indexOf("export function prepareDraftForDatabase")
      : source.length
  );
  // The SQL must NOT cut candidates by recency before distance ranking: the
  // query fetches bounding-box candidates (ORDER/LIMIT removed from SQL) and
  // applies the caller's limit only AFTER radius filtering + distance sort.
  const sql = fn.slice(fn.indexOf("`SELECT"), fn.indexOf("`", fn.indexOf("LIMIT")) + 1);
  assert.doesNotMatch(
    sql,
    /ORDER BY updated_at DESC\s+LIMIT/,
    "SQL must not rank/limit candidates by recency before distance filtering"
  );
  // Distance sort must happen before the final slice to the caller's limit.
  const sortIdx = fn.indexOf(".sort((a, b) => a.distance - b.distance)");
  const sliceIdx = fn.indexOf(".slice(0, safeLimit(limit, 1000))");
  assert.ok(sortIdx !== -1, "results must be sorted by distance");
  assert.ok(sliceIdx > sortIdx, "the caller limit applies after the distance sort");
});
