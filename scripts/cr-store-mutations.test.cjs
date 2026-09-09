const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-04: store mutations return awaitable persistence promises", () => {
  const source = read("src/store/placesStore.ts");
  // Mutations must expose a promise that resolves only after the ordered
  // write queue commits the row, so callers can await real persistence.
  const typeStart = source.indexOf("type PlacesState = {");
  assert.ok(typeStart !== -1, "PlacesState type block must exist");
  const types = source.slice(typeStart, source.indexOf("const preparePlace"));
  assert.match(
    types,
    /addPlace: \(draft: PlaceDraft\) => Promise<Place>/,
    "addPlace must return Promise<Place>"
  );
  assert.match(
    types,
    /updatePlace: \(id: string, draft: Partial<PlaceDraft>\) => Promise<void>/,
    "updatePlace must return Promise<void>"
  );
  assert.match(
    types,
    /updatePlacePrivateFields:[\s\S]*?=> Promise<void>/,
    "updatePlacePrivateFields must return Promise<void>"
  );
  assert.match(
    types,
    /deletePlace: \(id: string\) => Promise<void>/,
    "deletePlace must return Promise<void>"
  );
  assert.match(
    types,
    /importPlaces: \(places: Place\[\]\) => Promise<void>/,
    "importPlaces must return Promise<void>"
  );
});

test("CR-04: mutations await their queued write instead of detaching it", () => {
  const source = read("src/store/placesStore.ts");
  // Optimistic state updates may stay synchronous, but the action must not
  // detach the write: the returned promise resolves when the queue commits
  // and rejects when the write fails (after SQLite reconciliation).
  const storeStart = source.indexOf("export const usePlacesStore");
  assert.ok(storeStart !== -1, "usePlacesStore must exist");
  const store = source.slice(storeStart);
  const actions = ["addPlace:", "updatePlace:", "updatePlacePrivateFields:", "deletePlace:", "importPlaces:"];
  for (const marker of actions) {
    const start = store.indexOf(marker);
    assert.ok(start !== -1, `${marker} action must exist`);
    // Next action (or end of file) delimits this action's body.
    let end = store.length;
    for (const other of actions) {
      const candidate = store.indexOf(other, start + marker.length);
      if (candidate !== -1 && candidate < end) {
        end = candidate;
      }
    }
    const replace = store.indexOf("replacePlaces:", start);
    if (replace !== -1 && replace < end) {
      end = replace;
    }
    const body = store.slice(start, end);
    assert.doesNotMatch(
      body,
      /void enqueuePlaceWrite/,
      `${marker} must not detach its write with \`void\` — return the queue promise so callers await persistence`
    );
    assert.doesNotMatch(
      body,
      /\.catch\(\(\) => \{/,
      `${marker} must not swallow write failures; the caller-facing promise must reject after the queue reconciles state from SQLite`
    );
  }
});

test("CR-04: AddPlaceScreen awaits the mutation before showing the saved state", () => {
  const source = read("src/screens/AddPlaceScreen.tsx");
  const saveStart = source.indexOf("const save = async () => {");
  const saveEnd = source.indexOf("const isRtl =");
  assert.ok(saveStart !== -1 && saveEnd > saveStart, "save handler must exist");
  const save = source.slice(saveStart, saveEnd);
  // The store call must be awaited so the catch branch actually covers the
  // durable write, not just synchronous draft preparation.
  assert.doesNotMatch(
    save,
    /\n\s*(updatePlace|addPlace|deletePlace)\(/,
    "save must await the store mutation (fire-and-forget calls cannot fail the save flow)"
  );
  assert.match(
    save,
    /await (addPlace|updatePlace)\(/,
    "save must await addPlace/updatePlace before showing the saved state"
  );
  // Saved-state side effects must happen only after the awaited mutation.
  const saveCallIdx = save.indexOf("await addPlace");
  const updateCallIdx = save.indexOf("await updatePlace");
  const mutationIdx = Math.max(saveCallIdx, updateCallIdx);
  assert.ok(mutationIdx !== -1, "an awaited mutation call must exist in save");
  const successIdx = save.indexOf('t("add.saved")');
  assert.ok(
    successIdx > mutationIdx,
    'showMessage(t("add.saved")) must come after the awaited mutation'
  );
  // On failure the draft must survive: the form reset/navigation must happen
  // only after the awaited mutation, and the catch must re-enable retry.
  const finishIdx = save.indexOf("finishAddFlow();");
  assert.ok(
    finishIdx > mutationIdx,
    "finishAddFlow (which resets the draft) must run only after the awaited mutation"
  );
  assert.match(
    save,
    /setSaving\(false\)/,
    "the catch path must unblock the retry button"
  );
});

test("CR-04: AddPlaceScreen delete failure keeps the place and surfaces the error", () => {
  const source = read("src/screens/AddPlaceScreen.tsx");
  const delStart = source.search(/const deleteEditingPlace = (async )?\(\) => \{/);
  assert.ok(delStart !== -1, "deleteEditingPlace must exist");
  const del = source.slice(delStart, source.indexOf("const save = async () => {"));
  // deletePlace now rejects when the durable delete fails; the edit screen
  // must not navigate away (losing the retryable editing session) before the
  // delete commits, and must not drop the rejection on the floor.
  assert.match(
    del,
    /await deletePlace\(/,
    "deleteEditingPlace must await the store delete"
  );
  const awaitIdx = del.indexOf("await deletePlace(");
  const finishIdx = del.indexOf("finishAddFlow();");
  assert.ok(
    finishIdx > awaitIdx,
    "finishAddFlow must run only after the awaited delete commits"
  );
  assert.match(
    del,
    /catch/,
    "delete failure must be handled, not an unhandled rejection"
  );
});

test("CR-04: PlaceDetails private-field writes are awaited with visible failure", () => {
  const source = read("src/screens/PlaceDetailsScreen.tsx");
  const persistStart = source.indexOf("const persistPrivateFields = ");
  assert.ok(persistStart !== -1, "persistPrivateFields must exist");
  const persist = source.slice(persistStart, source.indexOf("const savePrivateFields = "));
  // The rating/notes debounce path must surface persistence failures now that
  // the mutation rejects; the old synchronous try/catch caught nothing async.
  assert.match(
    persist,
    /updatePlacePrivateFields\(place\.id/,
    "persistPrivateFields must still call the store mutation"
  );
  assert.doesNotMatch(
    persist,
    /\.catch\(\(\) => undefined\)|\.catch\(\(\) => \{\s*\}\)/,
    "the rejection must not be silently swallowed"
  );
  const menuDelStart = source.indexOf("title={t(\"common.delete\")}");
  assert.ok(menuDelStart !== -1, "the delete menu action must exist");
  const menuDel = source.slice(menuDelStart, source.indexOf("variant=\"danger\""));
  assert.match(
    menuDel,
    /await deletePlace\(|deletePlace\(place\.id\)\.catch|void deletePlace\(place\.id\)\.catch/,
    "the details delete must await or attach failure handling to the store delete"
  );
});
