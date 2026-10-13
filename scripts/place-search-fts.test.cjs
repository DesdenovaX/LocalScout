const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { functions } = require("./test-support.cjs");

const PLACE_SOURCE = fs.readFileSync("src/services/placeDatabase.ts", "utf8");
const APP_SOURCE = fs.readFileSync("src/services/appDatabase.ts", "utf8");

// The schema block is the single db.execAsync template literal in
// ensurePlaceDatabase; running it verbatim keeps this suite honest about the
// tables, indexes, triggers and FTS options the app really ships.
function placeSchemaSql() {
  const match = PLACE_SOURCE.match(/await db\.execAsync\(`([\s\S]*?)`\)/);
  assert.ok(match, "the places schema must stay one db.execAsync template literal");
  const { APP_DATA_SCHEMA_SQL } = functions("src/services/appDatabase.ts", ["APP_DATA_SCHEMA_SQL"]);
  const sql = match[1]
    .replace("${APP_DATA_SCHEMA_SQL}", APP_DATA_SCHEMA_SQL)
    .replace(/PRAGMA journal_mode = WAL;/, "");
  assert.doesNotMatch(sql, /\$\{/, "every schema interpolation must be resolved here, or the fixture is not the shipped schema");
  return sql;
}

const { placeSearchPredicate } = functions("src/services/placeDatabase.ts", ["placeSearchPredicate"]);
const placeWriter = functions("src/services/placeDatabase.ts", ["PLACE_COLUMNS", "writePlace"], {
  getPlaceDisplayName: (place, fallback) => place.displayName || place.name || fallback,
});

function openDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec(placeSchemaSql());
  return db;
}

function wrapperFor(db) {
  const txn = {
    runAsync: async (sql, params = []) => db.prepare(sql).run(...params),
    getFirstAsync: async (sql, params = []) => db.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql, params = []) => db.prepare(sql).all(...params),
  };
  return {
    ...txn,
    withExclusiveTransactionAsync: async (work) => {
      db.exec("BEGIN IMMEDIATE");
      try {
        await work(txn);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function place(id, displayName, searchText, photos = [], menuPhotos = []) {
  return {
    id,
    name: displayName,
    displayName,
    location: { latitude: 1, longitude: 2, address: null, countryCode: null },
    photos,
    menuPhotos,
    searchText,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const SEED = [
  place("p1", "قهوة النخيل", "قهوة النخيل كافيه القاهرة", ["file:///a.jpg"]),
  place("p2", "Shawarma Stop", "shawarma stop cairo street food", ["file:///b.jpg"]),
  place("p3", "Cafe Niemeyer", "cafe niemeyer new cairo", []),
  place("p4", "مطعم أبو طارق", "مطعم أبو طارق كشري اسكندرية", ["file:///b.jpg", "file:///d.jpg"]),
];

async function seeded() {
  const db = openDatabase();
  const dbw = wrapperFor(db);
  for (const entry of SEED) await placeWriter.writePlace(dbw, entry);
  return { db, dbw };
}

const baseline = (db, query) =>
  db
    .prepare("SELECT id FROM places WHERE search_text LIKE ? OR display_name LIKE ? ORDER BY id")
    .all(`%${query}%`, `%${query}%`)
    .map((row) => row.id);

const accelerated = (db, query, alias = "") => {
  const prefix = alias ? `${alias}.` : "";
  const from = alias ? "places p" : "places";
  return db
    .prepare(`SELECT ${prefix}id FROM ${from} WHERE ${placeSearchPredicate(query, alias)} ORDER BY ${prefix}id`)
    .all(`%${query}%`, `%${query}%`)
    .map((row) => row.id);
};

test("the shipped schema creates the trigram search index and the photo reference table", () => {
  const db = openDatabase();
  try {
    const object = (name) => db.prepare("SELECT type FROM sqlite_master WHERE name = ?").get(name);
    assert.equal(object("place_photos").type, "table");
    assert.equal(object("idx_place_photos_uri").type, "index");
    assert.equal(object("place_search_fts").type, "table");
    for (const trigger of ["place_search_insert", "place_search_delete", "place_search_update"]) {
      assert.equal(object(trigger).type, "trigger", `${trigger} must exist to keep FTS in sync`);
    }
    const fts = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'place_search_fts'").get().sql;
    assert.match(fts, /tokenize='trigram'/);
    assert.match(fts, /content='places'/);
    assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1, "cascade cleanup depends on foreign keys");
  } finally {
    db.close();
  }
});

test("the accelerated predicate returns exactly what the plain LIKE scan returned", async () => {
  const { db } = await seeded();
  try {
    const queries = ["قهوة", "قاهر", "مطعم أبو", "طارق", "cafe", "CAFE", "sha", "sh", "zzz", "%", "_", "نيي", "street food"];
    for (const query of queries) {
      const expected = baseline(db, query);
      assert.deepEqual(accelerated(db, query), expected, `search "${query}" diverged from the LIKE baseline`);
      assert.deepEqual(accelerated(db, query, "p"), expected, `aliased search "${query}" diverged from the LIKE baseline`);
    }
    assert.ok(baseline(db, "cafe").length > 0, "the fixture must actually match, or the comparison proves nothing");
  } finally {
    db.close();
  }
});

test("short and wildcard queries fall back to the unindexed predicate", () => {
  for (const query of ["sh", "ق", "%", "a_", "%%"]) {
    const predicate = placeSearchPredicate(query);
    assert.match(predicate, /search_text LIKE \?/, `"${query}" must use the LIKE fallback`);
    assert.doesNotMatch(predicate, /place_search_fts/, `"${query}" must not query the trigram index`);
  }
  for (const query of ["cafe", "قهوة", "abc"]) {
    const predicate = placeSearchPredicate(query);
    assert.match(predicate, /place_search_fts/, `"${query}" must use the trigram index`);
    assert.match(predicate, /UNION/, "the predicate must cover both indexed columns");
  }
  assert.match(placeSearchPredicate("cafe", "p"), /p\.rowid IN/);
});

test("inserts, edits and deletes keep the search index in sync", async () => {
  const { db, dbw } = await seeded();
  try {
    const count = () => db.prepare("SELECT count(*) n FROM place_search_fts").get().n;
    assert.equal(count(), SEED.length, "the insert trigger must index every place");

    // A re-save goes through the INSERT ... ON CONFLICT DO UPDATE path.
    await placeWriter.writePlace(dbw, place("p2", "Shawarma Stop", "shawarma stop dixy basement", ["file:///b.jpg"]));
    assert.deepEqual(accelerated(db, "dixy"), ["p2"], "an edit must become searchable");
    assert.deepEqual(accelerated(db, "street"), [], "the replaced text must stop matching");
    assert.equal(count(), SEED.length, "an edit must not duplicate index rows");
    assert.equal(db.prepare("INSERT INTO place_search_fts(place_search_fts) VALUES ('integrity-check')").run().changes, 1);

    db.exec("DELETE FROM places WHERE id = 'p3'");
    assert.deepEqual(accelerated(db, "niemeyer"), [], "a delete must drop the index row");
    assert.equal(count(), SEED.length - 1);
  } finally {
    db.close();
  }
});

test("the index rebuild recovers rows that were written before it existed", async () => {
  const { db } = await seeded();
  try {
    db.exec("INSERT INTO place_search_fts(place_search_fts) VALUES ('delete-all')");
    assert.deepEqual(accelerated(db, "cafe"), [], "the fixture must start from an empty index");

    // initializePlaceSearchIndex runs exactly this statement once per database.
    db.exec("INSERT INTO place_search_fts(place_search_fts) VALUES ('rebuild')");
    assert.deepEqual(accelerated(db, "cafe"), ["p3"], "the rebuild must re-index existing places");
    assert.deepEqual(accelerated(db, "قهوة"), ["p1"]);
  } finally {
    db.close();
  }
});

test("deleting a place drops only the photos no other place references", async () => {
  const { db } = await seeded();
  const dropped = [];
  const { safeParseStringArray, deletePlaceFromDatabase } = functions(
    "src/services/placeDatabase.ts",
    ["safeParseStringArray", "deletePlaceFromDatabase"],
    {
      ensurePlaceDatabase: async () => {},
      getPlaceDatabase: async () => wrapperFor(db),
      deletePhotoFileIfUnreferenced: (uri) => dropped.push(uri),
    }
  );
  try {
    await deletePlaceFromDatabase("p1");
    assert.deepEqual(dropped, ["file:///a.jpg"], "an exclusive photo must be released");

    dropped.length = 0;
    await deletePlaceFromDatabase("p4");
    assert.deepEqual(dropped, ["file:///d.jpg"], "a photo shared with another place must be kept");
    assert.equal(db.prepare("SELECT count(*) n FROM places WHERE id = 'p4'").get().n, 0);
    assert.deepEqual(
      db
        .prepare("SELECT place_id, uri FROM place_photos ORDER BY place_id, uri")
        .all()
        .map((row) => ({ place_id: row.place_id, uri: row.uri })),
      [{ place_id: "p2", uri: "file:///b.jpg" }],
      "the deleted rows must cascade out of place_photos"
    );

    // Unknown ids must stay a no-op.
    dropped.length = 0;
    await deletePlaceFromDatabase("missing");
    assert.deepEqual(dropped, []);
    assert.equal(safeParseStringArray('["file:///x.jpg", 7, null]').length, 1);
  } finally {
    db.close();
  }
});

test("every place write path maintains the photo references, including restore", () => {
  assert.match(PLACE_SOURCE, /CREATE TABLE IF NOT EXISTS place_photos/);
  assert.match(PLACE_SOURCE, /backfillPlacePhotoReferences/);
  const restore = APP_SOURCE.slice(
    APP_SOURCE.indexOf("export async function restorePlacesTransaction"),
    APP_SOURCE.indexOf("await ensureAppDatabaseAsync();", APP_SOURCE.indexOf("export async function restorePlacesTransaction"))
  );
  assert.match(restore, /await ensurePlaceDatabase\(\)/, "restore must prepare the places schema itself");
  assert.match(restore, /await writePlace\(txn, normalized\)/, "restore must write normalized places through the shared writer");
  assert.doesNotMatch(restore, /ensureAppDatabaseAsync\(\)/, "the app-database initializer is not the places initializer");
});
