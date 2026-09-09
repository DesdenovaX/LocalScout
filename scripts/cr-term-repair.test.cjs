const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-21: term repair and payload backfill run to completion in batches", () => {
  const source = read("src/services/placeDatabase.ts");

  const repair = source.slice(
    source.indexOf("async function rebuildMissingPlaceTerms"),
    source.indexOf("export async function writePlace")
  );
  // Repair must LOOP batches until no eligible rows remain, and only write
  // the completed marker when the queue is genuinely empty — not after a
  // single 1,000-row batch.
  assert.match(
    repair,
    /while|do \{/,
    "repair must batch in a loop"
  );
  const markerWrite = repair.indexOf('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", [PLACE_TERMS_REPAIR_META_KEY, "1"]');
  const loopEnd = repair.lastIndexOf("}");
  assert.ok(
    markerWrite !== -1 && markerWrite < loopEnd,
    "marker write stays inside the loop-controlled function"
  );
  assert.match(
    repair,
    /rows\.length === 0/,
    "loop must terminate on an empty batch"
  );

  const backfill = source.slice(
    source.indexOf("async function backfillPlacePayloads"),
    source.indexOf("async function rebuildMissingPlaceTerms")
  );
  // Payload backfill must also run to completion, one batch per call is not
  // enough for large datasets.
  assert.match(
    backfill,
    /while|for \(;;\)|do \{/,
    "payload backfill must batch in a loop"
  );
});
