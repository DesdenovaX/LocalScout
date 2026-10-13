const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { functions, evaluate, deferred, tick } = require("./test-support.cjs");
function fixture() {
  const db = new DatabaseSync(":memory:");
  const { APP_DATA_SCHEMA_SQL } = functions("src/services/appDatabase.ts", ["APP_DATA_SCHEMA_SQL"]);
  db.exec("PRAGMA foreign_keys=ON;" + APP_DATA_SCHEMA_SQL);
  const wrapper = {
    runSync: (q, p = []) => db.prepare(q).run(...p),
    withTransactionSync: (f) => {
      db.exec("BEGIN");
      try {
        f();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const api = functions(
    "src/services/appDatabase.ts",
    ["upsertShoppingListSync", "upsertShoppingItemSync", "upsertShoppingItemsSync", "updateShoppingLinksSync"],
    { ensureAppDatabaseSync: () => wrapper, assertDataWritable: () => {} }
  );
  const list = { id: "L", name: "List", notificationsEnabled: true, createdAt: "2026-09-08", updatedAt: "2026-09-08" };
  const item = {
    id: "I",
    listId: "L",
    serviceName: "Milk",
    notificationsEnabled: true,
    isLinked: false,
    priority: "low",
    isCompleted: false,
    createdAt: "2026-09-08",
  };
  api.upsertShoppingListSync(list);
  api.upsertShoppingItemSync(item);
  return { db, api, list, item };
}
test("renaming and toggling list preserves its children with SQLite foreign keys enabled", () => {
  const { db, api, list } = fixture();
  try {
    for (const notificationsEnabled of [false, true]) {
      api.upsertShoppingListSync({ ...list, name: "Renamed", notificationsEnabled });
      assert.equal(db.prepare("SELECT count(*) n FROM shopping_items").get().n, 1);
    }
  } finally {
    db.close();
  }
});
test("item batch rolls back completely when a later item fails", () => {
  const { db, api, item } = fixture();
  try {
    assert.throws(() =>
      api.upsertShoppingItemsSync([
        { ...item, id: "new" },
        { ...item, id: "bad", listId: "missing" },
      ])
    );
    assert.equal(db.prepare("SELECT count(*) n FROM shopping_items").get().n, 1);
  } finally {
    db.close();
  }
});
test("link reconciliation cannot overwrite newer list settings", () => {
  const { db, api, list, item } = fixture();
  try {
    api.upsertShoppingListSync({ ...list, name: "New name", notificationsEnabled: false });
    api.updateShoppingLinksSync([{ ...item, isLinked: true }]);
    const row = db.prepare("SELECT name,notifications_enabled FROM shopping_lists").get();
    assert.equal(row.name, "New name");
    assert.equal(row.notifications_enabled, 0);
  } finally {
    db.close();
  }
});
test("term repair advances past 2501 termless candidates and revisits the old marker", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE places(id TEXT PRIMARY KEY); CREATE TABLE place_terms(place_id TEXT); CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT); INSERT INTO meta VALUES ('place_terms_repair:v2','1');"
  );
  const add = db.prepare("INSERT INTO places VALUES (?)");
  for (let i = 0; i < 2501; i++) add.run(String(i).padStart(5, "0"));
  let reads = 0;
  const wrapper = {
    getFirstAsync: async (q, p) => db.prepare(q).get(...p),
    getAllAsync: async (q, p) => {
      assert.ok(++reads < 10);
      return db.prepare(q).all(...p);
    },
    withExclusiveTransactionAsync: async (f) => f(wrapper),
    runAsync: async (q, p = []) => db.prepare(q).run(...p),
  };
  const api = functions("src/services/placeDatabase.ts", ["PLACE_TERMS_REPAIR_META_KEY", "rebuildMissingPlaceTerms"], {
    selectPlaceColumns: () => "p.*",
    rowToPlace: (r) => r,
    writePlaceTerms: async (txn, row) => {
      if (Number(row.id) % 2) await txn.runAsync("INSERT INTO place_terms VALUES (?)", [row.id]);
    },
  });
  try {
    await api.rebuildMissingPlaceTerms(wrapper);
    assert.equal(reads, 4);
    assert.equal(db.prepare("SELECT count(*) n FROM place_terms").get().n, 1250);
    assert.equal(db.prepare("SELECT value FROM meta WHERE key=?").get(api.PLACE_TERMS_REPAIR_META_KEY).value, "1");
  } finally {
    db.close();
  }
});
test("maintenance reserves before draining, rejects overlapping writes and invalidates delayed work", async () => {
  const api = evaluate(fs.readFileSync("src/services/dataMaintenance.ts", "utf8"));
  const generation = api.getDataGeneration();
  const drain = deferred();
  let entered = false;
  const run = api.runDataMaintenance(
    () => drain.promise,
    async () => {
      entered = true;
    }
  );
  assert.throws(api.assertDataWritable, /MAINTENANCE/);
  assert.equal(api.isDataGenerationCurrent(generation), false);
  assert.equal(entered, false);
  drain.resolve();
  await run;
  assert.equal(entered, true);
  assert.doesNotThrow(api.assertDataWritable);
  assert.equal(api.isDataGenerationCurrent(generation), false);
  await assert.rejects(
    api.runDataMaintenance(
      async () => {},
      async () => {
        throw Error("failure");
      }
    )
  );
  assert.doesNotThrow(api.assertDataWritable);
});
test("native tracking compensates a start completing after disable and serializes stop/start", async () => {
  const { createTrackingController } = evaluate(fs.readFileSync("src/services/trackingController.ts", "utf8"));
  const start = deferred();
  let started = false,
    active = 0,
    maxActive = 0,
    stops = 0;
  const controller = createTrackingController({
    isStarted: async () => started,
    requestPermission: async () => true,
    start: async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await start.promise;
      started = true;
      active--;
    },
    stop: async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      started = false;
      stops++;
      active--;
    },
    cancelNotifications: async () => {},
  });
  const first = controller.setDesired(true);
  await tick();
  const second = controller.setDesired(false);
  start.resolve();
  await Promise.all([first, second]);
  assert.equal(started, false);
  assert.equal(stops, 1);
  assert.equal(maxActive, 1);
  await controller.setDesired(true);
  assert.equal(started, true);
  await controller.setDesired(false);
  assert.equal(started, false);
});
