const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { functions, evaluate } = require("./test-support.cjs");

const sourcePlace = (id, changes = {}) => ({
  id,
  name: "Corner Pharmacy",
  location: { latitude: 30.0444, longitude: 31.2357, address: "Tahrir Square", countryCode: "EG" },
  categories: ["Pharmacy"],
  keywords: ["Medicine", "Open late"],
  phoneNumbers: ["+201234567890"],
  photos: [{ mimeType: "image/jpeg", base64: "aGVsbG8=" }],
  menuPhotos: [],
  personalNote: "Sender's private note",
  personalRating: 5,
  publicNote: "Next to the station",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  ...changes,
});

function fixture(initial = []) {
  const rows = new Map(initial.map((place) => [place.id, structuredClone(place)]));
  const files = new Set();
  let picked = [], photoWrites = 0, commits = 0, failCommit = false;
  const makeApi = () => {
    const maintenance = evaluate(fs.readFileSync("src/services/dataMaintenance.ts", "utf8"));
    const photoOwnership = functions("src/services/photos.ts", ["withPhotoImport"], {
      retainPhoto: () => {},
      releasePhotos: () => {},
      deletePhotoFileIfUnreferenced: (uri) => files.delete(uri),
    });
    return functions(
      "src/services/backup.ts",
      [
        "pickAndImportSharedPlacesFile", "parseSharedPlaces", "selectNewSharedPlaces", "sharedPlaceIdentity",
        "importBackupPlaces", "mapWithBoundedConcurrency", "backupPlaceToPlace", "isRecord", "isValidBackupPlace",
        "assertPhotoBudget", "cleanOptionalText", "cleanText", "cleanStringArray", "clampNumber", "sanitizeWorkingHours",
      ],
      {
        ...maintenance,
        ...photoOwnership,
        PHOTO_CONCURRENCY: 4,
        SHARED_PLACES_VERSION: 1,
        MAX_AGGREGATE_PHOTO_BYTES: 1000,
        CONTROL_CHARS: /[\u0000-\u001f\u007f]/g,
        TIME_RE: /^([01]\d|2[0-3]):[0-5]\d$/,
        countBackupPlacePhotoBytes: () => 0,
        sanitizeCountryCode: (code) => typeof code === "string" ? code.toUpperCase() : undefined,
        sanitizeIsoDate: (date) => date,
        normalizePhoneNumbers: (values) => [...new Set(values.filter(Boolean))],
        uuid: () => { throw Error("A shared place must retain its source ID"); },
        awaitPendingPlaceWrites: async () => {},
        pickTextDocument: async () => JSON.stringify({ app: "LocalScout", type: "shared-places", version: 1, places: picked }),
        loadAllPlacesFromDatabase: async () => Array.from(rows.values()),
        upsertPlacesInDatabase: async (places) => {
          commits++;
          if (failCommit) {
            failCommit = false;
            throw Error("SQLite transaction failed");
          }
          places.forEach((place) => rows.set(place.id, place));
        },
        writeImportedPhoto: async (_, track) => {
          const uri = `file:///docs/places/import-${++photoWrites}.jpg`;
          track(uri);
          files.add(uri);
          return uri;
        },
        cleanupUnreferencedPlacePhotos: async () => {},
      }
    );
  };
  return {
    rows, files, makeApi,
    pick: (places) => { picked = places; },
    failNextCommit: () => { failCommit = true; },
    get photoWrites() { return photoWrites; },
    get commits() { return commits; },
  };
}

test("reimport after restart adds no rows/photos and preserves local edits", async () => {
  const f = fixture();
  f.pick([sourcePlace("sender-1")]);
  const first = await f.makeApi().pickAndImportSharedPlacesFile();
  assert.equal(first.places.length, 1);
  assert.equal(first.skippedCount, 0);
  assert.equal(f.rows.get("sender-1").personalNote, undefined);
  assert.equal(f.rows.get("sender-1").personalRating, 0);
  Object.assign(f.rows.get("sender-1"), { name: "My renamed pharmacy", personalNote: "Keep this", personalRating: 4 });
  const before = structuredClone(f.rows.get("sender-1"));
  const second = await f.makeApi().pickAndImportSharedPlacesFile();
  assert.equal(second.places.length, 0);
  assert.equal(second.skippedCount, 1);
  assert.equal(f.rows.size, 1);
  assert.equal(f.photoWrites, 1);
  assert.equal(f.commits, 1);
  assert.deepEqual(structuredClone(f.rows.get("sender-1")), before);
});

test("old random-ID imports are recognized without overwriting their notes or photos", async () => {
  const legacy = sourcePlace("old-random-id", {
    photos: ["file:///docs/places/legacy.jpg"], personalNote: "My own note", personalRating: 3,
    keywords: ["Open late", "Medicine"], createdAt: "2026-09-01T00:00:00.000Z",
  });
  const f = fixture([legacy]);
  f.pick([sourcePlace("original-sender-id")]);
  const result = await f.makeApi().pickAndImportSharedPlacesFile();
  assert.equal(result.skippedCount, 1);
  assert.equal(f.photoWrites, 0);
  assert.equal(f.commits, 0);
  assert.deepEqual(f.rows.get(legacy.id), legacy);
});

test("mixed imports add only new branches and collapse repeated IDs within the file", async () => {
  const f = fixture([sourcePlace("existing")]);
  const branch = sourcePlace("new-branch", { location: { latitude: 30.05, longitude: 31.24 } });
  f.pick([sourcePlace("existing"), branch, branch]);
  const result = await f.makeApi().pickAndImportSharedPlacesFile();
  assert.equal(result.places.length, 1);
  assert.equal(result.skippedCount, 2);
  assert.equal(f.rows.size, 2);
  assert.equal(f.photoWrites, 1);
});

test("co-located places with different public details and anonymous source IDs remain separate", async () => {
  const anonymous = { name: undefined, categories: [], keywords: [], phoneNumbers: [], publicNote: undefined, location: { latitude: 1, longitude: 2 } };
  const f = fixture([sourcePlace("existing")]);
  f.pick([
    sourcePlace("different-shop", { name: "Corner Bakery" }),
    sourcePlace("anonymous-1", anonymous),
    sourcePlace("anonymous-2", anonymous),
  ]);
  const result = await f.makeApi().pickAndImportSharedPlacesFile();
  assert.equal(result.places.length, 3);
  assert.equal(f.rows.size, 4);
});

test("duplicate detection reads the full durable dataset beyond the UI's 1000-place cache", async () => {
  const existing = Array.from({ length: 1001 }, (_, index) => sourcePlace(`place-${index}`, { name: `Shop ${index}`, photos: [] }));
  const f = fixture(existing);
  f.pick([sourcePlace("place-1000", { name: "An edited source name" })]);
  const result = await f.makeApi().pickAndImportSharedPlacesFile();
  assert.equal(result.skippedCount, 1);
  assert.equal(f.rows.size, 1001);
  assert.equal(f.commits, 0);
});

test("malformed entries reject the entire import before any photos or database writes", async () => {
  const f = fixture([sourcePlace("existing")]);
  f.pick([sourcePlace("new"), null]);
  await assert.rejects(f.makeApi().pickAndImportSharedPlacesFile(), /UNSUPPORTED/);
  assert.equal(f.rows.size, 1);
  assert.equal(f.photoWrites, 0);
  assert.equal(f.commits, 0);
});

test("failed durable import cleans new photos and can be retried", async () => {
  const f = fixture();
  f.pick([sourcePlace("new")]);
  f.failNextCommit();
  const api = f.makeApi();
  await assert.rejects(api.pickAndImportSharedPlacesFile(), /SQLite transaction failed/);
  assert.equal(f.rows.size, 0);
  assert.equal(f.files.size, 0);
  // The failed import must release its maintenance barrier and not mark IDs imported.
  const retry = await api.pickAndImportSharedPlacesFile();
  assert.equal(retry.places.length, 1);
  assert.equal(f.rows.size, 1);
  assert.equal(f.files.size, 1);
});
