import { assertDataWritable, getDataGeneration, isDataGenerationCurrent } from "./dataMaintenance";
import * as SQLite from "expo-sqlite";
import { ShoppingItem, ShoppingList } from "../types/shoppingItem";
import { LOCAL_SCOUT_DATABASE_NAME } from "./databaseConfig";
import { getTermCompactIdentityKey } from "./termFormatting";
import { ensurePlaceDatabase, preparePlaceForDatabase, writePlace, writePlaceTerms } from "./placeDatabase";
import type { Place } from "../types/place";

export const APP_DATA_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS app_json (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS managed_terms (
    type TEXT NOT NULL,
    term TEXT NOT NULL,
    compact_term TEXT NOT NULL,
    search_text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (type, compact_term)
  );
  CREATE INDEX IF NOT EXISTS idx_managed_terms_type_term ON managed_terms (type, term COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS idx_managed_terms_type_compact ON managed_terms (type, compact_term);
  CREATE TABLE IF NOT EXISTS shopping_lists (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    notifications_enabled INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS shopping_items (
    id TEXT PRIMARY KEY NOT NULL,
    list_id TEXT NOT NULL,
    service_name TEXT NOT NULL,
    quantity TEXT,
    linked_keyword TEXT,
    is_linked INTEGER NOT NULL,
    notifications_enabled INTEGER NOT NULL,
    priority TEXT NOT NULL,
    due_date TEXT,
    is_completed INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    FOREIGN KEY (list_id) REFERENCES shopping_lists(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_shopping_items_list_id ON shopping_items (list_id);
  CREATE INDEX IF NOT EXISTS idx_shopping_items_notifications ON shopping_items (notifications_enabled, is_completed);
  CREATE INDEX IF NOT EXISTS idx_shopping_items_service_name ON shopping_items (service_name COLLATE NOCASE);
  UPDATE shopping_items SET priority = 'normal' WHERE priority NOT IN ('normal', 'high');
`;

export type ManagedTermType = "category" | "tag";

export type ShoppingDatabaseSnapshot = {
  activeListId?: string;
  lists: ShoppingList[];
  items: ShoppingItem[];
};

export type DurableAppDataSnapshot = {
  appJson: Record<string, unknown>;
  managedCategories: string[];
  managedTags: string[];
  shopping: ShoppingDatabaseSnapshot;
};

type StringRow = { name: string };
type AppJsonRow = {
  key: string;
  value: string;
};

type ManagedTermRow = {
  term: string;
};

type ShoppingListRow = {
  id: string;
  name: string;
  notifications_enabled: number;
  created_at: string;
  updated_at: string;
};

type ShoppingItemRow = {
  id: string;
  list_id: string;
  service_name: string;
  quantity: string | null;
  linked_keyword: string | null;
  is_linked: number;
  notifications_enabled: number;
  priority: string;
  due_date: string | null;
  is_completed: number;
  created_at: string;
  updated_at: string | null;
};

// IMPORTANT: Open the database exactly ONCE and share that single handle for both
// sync and async calls. expo-sqlite creates a distinct native connection per
// openDatabase* call on the same filename; opening it twice (sync at launch + async
// on first save) produced two native connections to one file, which corrupted SQLite
// state and crashed the app natively (Scudo "invalid chunk state when deallocating")
// when either connection was closed/finalized. A SQLiteDatabase opened via
// openDatabaseSync also exposes every *Async method, so one handle is sufficient.
let sharedDb: SQLite.SQLiteDatabase | undefined;
let sharedDbPromise: Promise<SQLite.SQLiteDatabase> | undefined;
let asyncInitPromise: Promise<void> | undefined;
let syncInitialized = false;

export function ensureAppDatabaseSync() {
  const db = getAppDatabaseSync();
  if (!syncInitialized) {
    db.execSync(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      ${APP_DATA_SCHEMA_SQL}
    `);
    syncInitialized = true;
  }
  return db;
}

export async function ensureAppDatabaseAsync() {
  if (!asyncInitPromise) {
    asyncInitPromise = getAppDatabaseAsync()
      .then(async (db) => {
        await db.execAsync(`
          PRAGMA journal_mode = WAL;
          PRAGMA foreign_keys = ON;
          ${APP_DATA_SCHEMA_SQL}
        `);
      })
      .catch((error) => {
        asyncInitPromise = undefined;
        throw error;
      });
  }
  return asyncInitPromise;
}

export function readAppJsonSync<T>(key: string, fallback: T, legacyValue?: T) {
  const db = ensureAppDatabaseSync();
  const row = db.getFirstSync<AppJsonRow>("SELECT key, value FROM app_json WHERE key = ?", [key]);
  if (row?.value) {
    return parseJson(row.value, fallback);
  }
  if (legacyValue !== undefined) {
    if (isDataGenerationCurrent(getDataGeneration())) writeAppJsonSync(key, legacyValue);
    return legacyValue;
  }
  return fallback;
}

export function writeAppJsonSync<T>(key: string, value: T) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  db.runSync(
    `INSERT OR REPLACE INTO app_json (key, value, updated_at)
     VALUES (?, ?, ?)`,
    [key, JSON.stringify(value), new Date().toISOString()]
  );
}

export function removeAppJsonSync(key: string) {
  assertDataWritable();
  ensureAppDatabaseSync().runSync("DELETE FROM app_json WHERE key = ?", [key]);
}

export function loadManagedTermsSync(type: ManagedTermType, fallback: string[] = []) {
  const db = ensureAppDatabaseSync();
  const initialized = readAppJsonSync<boolean>(managedTermInitializedKey(type), false);
  const rows = db.getAllSync<ManagedTermRow>(
    `SELECT term
     FROM managed_terms
     WHERE type = ?
     ORDER BY term COLLATE NOCASE ASC`,
    [type]
  );
  if (rows.length > 0 || initialized) {
    return rows.map((row) => row.term);
  }
  if (isDataGenerationCurrent(getDataGeneration())) replaceManagedTermsSync(type, fallback);
  return fallback;
}

export function replaceManagedTermsSync(type: ManagedTermType, terms: string[]) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  const now = new Date().toISOString();
  db.withTransactionSync(() => {
    db.runSync("DELETE FROM managed_terms WHERE type = ?", [type]);
    for (const term of terms) {
      writeManagedTermSync(db, type, term, now);
    }
    db.runSync(
      `INSERT OR REPLACE INTO app_json (key, value, updated_at)
       VALUES (?, ?, ?)`,
      [managedTermInitializedKey(type), JSON.stringify(true), now]
    );
  });
}

export function loadShoppingSnapshotSync(): ShoppingDatabaseSnapshot | undefined {
  const db = ensureAppDatabaseSync();
  const lists = db
    .getAllSync<ShoppingListRow>(
      `SELECT id, name, notifications_enabled, created_at, updated_at
       FROM shopping_lists
       ORDER BY created_at ASC`,
      []
    )
    .map(rowToShoppingList);
  const items = db
    .getAllSync<ShoppingItemRow>(
      `SELECT id, list_id, service_name, quantity, linked_keyword, is_linked,
              notifications_enabled, priority, due_date, is_completed, created_at, updated_at
       FROM shopping_items
       ORDER BY created_at DESC`,
      []
    )
    .map(rowToShoppingItem);
  const activeListId = readAppJsonSync<string | undefined>("active_shopping_list", undefined);
  if (lists.length === 0 && items.length === 0 && !activeListId) {
    return undefined;
  }
  return { activeListId, lists, items };
}

// CR-22: targeted row-level writers for normal shopping mutations. The
// whole-snapshot replace above stays for migration/restore only — ordinary
// edits must not delete and reinsert every list and item on the JS thread.
export function upsertShoppingListSync(list: ShoppingList) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  db.runSync(
    `INSERT INTO shopping_lists
     (id, name, notifications_enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name,
       notifications_enabled=excluded.notifications_enabled, updated_at=excluded.updated_at`,
    [list.id, list.name, list.notificationsEnabled ? 1 : 0, list.createdAt, list.updatedAt]
  );
}

export function upsertShoppingItemSync(item: ShoppingItem) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  db.runSync(
    `INSERT OR REPLACE INTO shopping_items
     (id, list_id, service_name, quantity, linked_keyword, is_linked,
      notifications_enabled, priority, due_date, is_completed, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      item.id,
      item.listId,
      item.serviceName,
      item.quantity ?? null,
      item.linkedKeyword ?? null,
      item.isLinked ? 1 : 0,
      item.notificationsEnabled ? 1 : 0,
      item.priority === "high" ? "high" : "normal",
      item.dueDate ?? null,
      item.isCompleted ? 1 : 0,
      item.createdAt,
      new Date().toISOString(),
    ]
  );
}

export function upsertShoppingItemsSync(items: ShoppingItem[]) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  db.withTransactionSync(() => {
    for (const item of items) upsertShoppingItemSync(item);
  });
}

export function updateShoppingLinksSync(items: ShoppingItem[]) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  db.withTransactionSync(() => {
    for (const item of items) {
      db.runSync("UPDATE shopping_items SET is_linked = ? WHERE id = ?", [item.isLinked ? 1 : 0, item.id]);
    }
  });
}

export function deleteShoppingItemSync(id: string) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  db.runSync("DELETE FROM shopping_items WHERE id = ?", [id]);
}

export function deleteShoppingListSync(id: string) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  db.withTransactionSync(() => {
    db.runSync("DELETE FROM shopping_items WHERE list_id = ?", [id]);
    db.runSync("DELETE FROM shopping_lists WHERE id = ?", [id]);
  });
}

export function writeActiveShoppingListSync(id: string) {
  assertDataWritable();
  writeAppJsonSync("active_shopping_list", id);
}

export function replaceShoppingSnapshotSync(snapshot: ShoppingDatabaseSnapshot) {
  assertDataWritable();
  const db = ensureAppDatabaseSync();
  const now = new Date().toISOString();
  db.withTransactionSync(() => {
    db.runSync("DELETE FROM shopping_items", []);
    db.runSync("DELETE FROM shopping_lists", []);
    for (const list of snapshot.lists) {
      db.runSync(
        `INSERT OR REPLACE INTO shopping_lists
         (id, name, notifications_enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [list.id, list.name, list.notificationsEnabled ? 1 : 0, list.createdAt, list.updatedAt]
      );
    }
    for (const item of snapshot.items) {
      db.runSync(
        `INSERT OR REPLACE INTO shopping_items
         (id, list_id, service_name, quantity, linked_keyword, is_linked,
          notifications_enabled, priority, due_date, is_completed, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.listId,
          item.serviceName,
          item.quantity ?? null,
          item.linkedKeyword ?? null,
          item.isLinked ? 1 : 0,
          item.notificationsEnabled ? 1 : 0,
          item.priority === "high" ? "high" : "normal",
          item.dueDate ?? null,
          item.isCompleted ? 1 : 0,
          item.createdAt,
          now,
        ]
      );
    }
    db.runSync(
      `INSERT OR REPLACE INTO app_json (key, value, updated_at)
       VALUES (?, ?, ?)`,
      ["active_shopping_list", JSON.stringify(snapshot.activeListId), now]
    );
  });
}

export async function readDurableAppDataFromDatabaseSnapshot(
  bytes: Uint8Array
): Promise<DurableAppDataSnapshot & { validSnapshot: boolean }> {
  // The snapshot handle is a temporary native resource: it must be closed on
  // every path (CR-09), including validation failures (CR-02).
  const snapshotDb = await SQLite.deserializeDatabaseAsync(bytes, { finalizeUnusedStatementsBeforeClosing: false });
  try {
    // An incompatible or corrupt snapshot is NOT the same as a valid empty
    // one: distinguish them so restore can reject garbage instead of
    // silently treating it as empty (audit LS-02, CR-02). Required-table
    // reads are NOT wrapped in safeGetAllAsync — a SQL failure on a
    // required table must surface, not read as "empty database".
    const requiredTables = await getAllRowsAsync<StringRow>(snapshotDb, "SELECT name FROM sqlite_master WHERE type = 'table'");
    const tableNames = new Set(requiredTables.map((row) => row.name));
    const validSnapshot = ["app_json", "managed_terms", "shopping_lists", "shopping_items"].every((table) => tableNames.has(table));
    if (!validSnapshot) {
      return emptyInvalidSnapshot();
    }

    // CR-02: validate required columns exist before reading, so a snapshot
    // with the right table names but a missing/renamed column is rejected
    // instead of parsed as an empty dataset.
    const requiredColumns: Record<string, string[]> = {
      app_json: ["key", "value"],
      managed_terms: ["term", "type"],
      shopping_lists: ["id", "name", "notifications_enabled", "created_at", "updated_at"],
      shopping_items: [
        "id",
        "list_id",
        "service_name",
        "quantity",
        "linked_keyword",
        "is_linked",
        "notifications_enabled",
        "priority",
        "due_date",
        "is_completed",
        "created_at",
        "updated_at",
      ],
    };
    for (const [table, columns] of Object.entries(requiredColumns)) {
      const infoRows = await getAllRowsAsync<StringRow>(snapshotDb, `PRAGMA table_info(${table})`);
      const present = new Set(infoRows.map((row) => row.name));
      const missing = columns.filter((column) => !present.has(column));
      if (missing.length > 0) {
        return emptyInvalidSnapshot();
      }
    }

    const appJsonRows = await getAllRowsAsync<AppJsonRow>(snapshotDb, "SELECT key, value FROM app_json");
    const appJson: Record<string, unknown> = {};
    appJsonRows.forEach((row) => {
      appJson[row.key] = parseJson(row.value, undefined);
    });

    const managedCategories = (
      await getAllRowsAsync<ManagedTermRow>(
        snapshotDb,
        "SELECT term FROM managed_terms WHERE type = 'category' ORDER BY term COLLATE NOCASE ASC"
      )
    ).map((row) => row.term);
    const managedTags = (
      await getAllRowsAsync<ManagedTermRow>(
        snapshotDb,
        "SELECT term FROM managed_terms WHERE type = 'tag' ORDER BY term COLLATE NOCASE ASC"
      )
    ).map((row) => row.term);
    const lists = (
      await getAllRowsAsync<ShoppingListRow>(
        snapshotDb,
        `SELECT id, name, notifications_enabled, created_at, updated_at
           FROM shopping_lists
           ORDER BY created_at ASC`
      )
    ).map(rowToShoppingList);
    const items = (
      await getAllRowsAsync<ShoppingItemRow>(
        snapshotDb,
        `SELECT id, list_id, service_name, quantity, linked_keyword, is_linked,
                  notifications_enabled, priority, due_date, is_completed, created_at, updated_at
           FROM shopping_items
           ORDER BY created_at DESC`
      )
    ).map(rowToShoppingItem);
    const activeListId = typeof appJson.active_shopping_list === "string" ? appJson.active_shopping_list : undefined;

    return {
      appJson,
      managedCategories,
      managedTags,
      shopping: { activeListId, lists, items },
      validSnapshot,
    };
  } finally {
    // CR-09: this is a distinct temporary handle, unlike the shared live
    // database; never leave it open for native resources to accumulate.
    await snapshotDb.closeAsync();
  }
}

function emptyInvalidSnapshot(): DurableAppDataSnapshot & { validSnapshot: boolean } {
  return {
    appJson: {},
    managedCategories: [],
    managedTags: [],
    shopping: { activeListId: undefined, lists: [], items: [] },
    validSnapshot: false,
  };
}

export async function restorePlacesTransaction(snapshot: DurableAppDataSnapshot, placesToWrite: unknown[]) {
  // CR-01: one exclusive transaction replaces shopping/terms/app_json AND
  // the places tables, so restore can never leave durable data from
  // generation B and places from generation A (or the reverse).
  await ensurePlaceDatabase();
  const db = await getAppDatabaseAsync();
  const now = new Date().toISOString();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync("DELETE FROM shopping_items");
    await txn.runAsync("DELETE FROM shopping_lists");
    await txn.runAsync("DELETE FROM managed_terms");
    await txn.runAsync("DELETE FROM app_json");

    for (const [key, value] of Object.entries(snapshot.appJson)) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO app_json (key, value, updated_at)
         VALUES (?, ?, ?)`,
        [key, JSON.stringify(value), now]
      );
    }
    for (const term of snapshot.managedCategories) {
      await writeManagedTermAsync(txn, "category", term, now);
    }
    for (const term of snapshot.managedTags) {
      await writeManagedTermAsync(txn, "tag", term, now);
    }
    await txn.runAsync(
      `INSERT OR REPLACE INTO app_json (key, value, updated_at)
       VALUES (?, ?, ?)`,
      [managedTermInitializedKey("category"), JSON.stringify(true), now]
    );
    await txn.runAsync(
      `INSERT OR REPLACE INTO app_json (key, value, updated_at)
       VALUES (?, ?, ?)`,
      [managedTermInitializedKey("tag"), JSON.stringify(true), now]
    );

    for (const [key, value] of Object.entries(
      snapshot.shopping.activeListId ? { active_shopping_list: snapshot.shopping.activeListId } : {}
    )) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO app_json (key, value, updated_at)
         VALUES (?, ?, ?)`,
        [key, JSON.stringify(value), now]
      );
    }

    for (const list of snapshot.shopping.lists) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO shopping_lists
         (id, name, notifications_enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [list.id, list.name, list.notificationsEnabled ? 1 : 0, list.createdAt, now]
      );
    }
    for (const item of snapshot.shopping.items) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO shopping_items
         (id, list_id, service_name, quantity, linked_keyword, is_linked,
          notifications_enabled, priority, due_date, is_completed, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.listId,
          item.serviceName,
          item.quantity ?? null,
          item.linkedKeyword ?? null,
          item.isLinked ? 1 : 0,
          item.notificationsEnabled ? 1 : 0,
          item.priority === "high" ? "high" : "normal",
          item.dueDate ?? null,
          item.isCompleted ? 1 : 0,
          item.createdAt,
          now,
        ]
      );
    }

    // Places are written through the shared place-writer inside the same
    // transaction: the queue is quiesced by the caller before staging.
    await txn.runAsync("DELETE FROM place_terms");
    await txn.runAsync("DELETE FROM places");
    for (const place of placesToWrite) {
      // Portable photo conversion omits derived search fields. Rebuild them
      // before committing so restored categories/tags remain searchable.
      const normalized = preparePlaceForDatabase(place as Place, snapshot.managedCategories);
      await writePlace(txn, normalized);
      await writePlaceTerms(txn, normalized, snapshot.managedCategories, snapshot.managedTags);
    }
  });
}

export async function replaceDurableAppDataInDatabase(snapshot: DurableAppDataSnapshot) {
  await ensureAppDatabaseAsync();
  const db = await getAppDatabaseAsync();
  const now = new Date().toISOString();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync("DELETE FROM shopping_items");
    await txn.runAsync("DELETE FROM shopping_lists");
    await txn.runAsync("DELETE FROM managed_terms");
    await txn.runAsync("DELETE FROM app_json");

    for (const [key, value] of Object.entries(snapshot.appJson)) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO app_json (key, value, updated_at)
         VALUES (?, ?, ?)`,
        [key, JSON.stringify(value), now]
      );
    }
    for (const term of snapshot.managedCategories) {
      await writeManagedTermAsync(txn, "category", term, now);
    }
    for (const term of snapshot.managedTags) {
      await writeManagedTermAsync(txn, "tag", term, now);
    }
    await txn.runAsync(
      `INSERT OR REPLACE INTO app_json (key, value, updated_at)
       VALUES (?, ?, ?)`,
      [managedTermInitializedKey("category"), JSON.stringify(true), now]
    );
    await txn.runAsync(
      `INSERT OR REPLACE INTO app_json (key, value, updated_at)
       VALUES (?, ?, ?)`,
      [managedTermInitializedKey("tag"), JSON.stringify(true), now]
    );

    for (const list of snapshot.shopping.lists) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO shopping_lists
         (id, name, notifications_enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        [list.id, list.name, list.notificationsEnabled ? 1 : 0, list.createdAt, list.updatedAt]
      );
    }
    for (const item of snapshot.shopping.items) {
      await txn.runAsync(
        `INSERT OR REPLACE INTO shopping_items
         (id, list_id, service_name, quantity, linked_keyword, is_linked,
          notifications_enabled, priority, due_date, is_completed, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.listId,
          item.serviceName,
          item.quantity ?? null,
          item.linkedKeyword ?? null,
          item.isLinked ? 1 : 0,
          item.notificationsEnabled ? 1 : 0,
          item.priority === "high" ? "high" : "normal",
          item.dueDate ?? null,
          item.isCompleted ? 1 : 0,
          item.createdAt,
          item.createdAt,
        ]
      );
    }
  });
  syncInitialized = false;
}

export async function clearDurableAppDataInDatabase(includePlaces = false) {
  await ensureAppDatabaseAsync();
  const db = await getAppDatabaseAsync();
  await db.withExclusiveTransactionAsync(async (txn) => {
    if (includePlaces) {
      await txn.runAsync("DELETE FROM place_terms");
      await txn.runAsync("DELETE FROM places");
    }
    await txn.runAsync("DELETE FROM shopping_items");
    await txn.runAsync("DELETE FROM shopping_lists");
    await txn.runAsync("DELETE FROM managed_terms");
    await txn.runAsync("DELETE FROM app_json");
  });
  syncInitialized = false;
}

function getAppDatabaseSync() {
  if (!sharedDb) {
    // FTS5 can leave internal statements on the connection. Expo SQLite's
    // close-time sweep may finalize them twice; all app queries finalize their
    // own statements, so skip that native sweep for this and child transactions.
    sharedDb = SQLite.openDatabaseSync(LOCAL_SCOUT_DATABASE_NAME, { finalizeUnusedStatementsBeforeClosing: false });
  }
  return sharedDb;
}

export async function getAppDatabaseAsync() {
  if (!sharedDbPromise) {
    // Reuse the single sync-opened handle. A SQLiteDatabase opened via
    // openDatabaseSync also supports every *Async method, so there is no reason to
    // open a second native connection to the same file (which caused the crash).
    sharedDbPromise = Promise.resolve(getAppDatabaseSync()).catch((error) => {
      sharedDbPromise = undefined;
      throw error;
    });
  }
  return sharedDbPromise;
}

function writeManagedTermSync(db: SQLite.SQLiteDatabase, type: ManagedTermType, term: string, now: string) {
  const compact = getTermCompactIdentityKey(term);
  if (!term.trim() || !compact) {
    return;
  }
  db.runSync(
    `INSERT OR REPLACE INTO managed_terms
     (type, term, compact_term, search_text, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [type, term, compact, term.toLocaleLowerCase(), now, now]
  );
}

async function writeManagedTermAsync(db: SQLite.SQLiteDatabase, type: ManagedTermType, term: string, now: string) {
  const compact = getTermCompactIdentityKey(term);
  if (!term.trim() || !compact) {
    return;
  }
  await db.runAsync(
    `INSERT OR REPLACE INTO managed_terms
     (type, term, compact_term, search_text, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [type, term, compact, term.toLocaleLowerCase(), now, now]
  );
}

async function getAllRowsAsync<T>(db: SQLite.SQLiteDatabase, query: string) {
  return db.getAllAsync<T>(query, []);
}

function rowToShoppingList(row: ShoppingListRow): ShoppingList {
  return {
    id: row.id,
    name: row.name,
    notificationsEnabled: row.notifications_enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToShoppingItem(row: ShoppingItemRow): ShoppingItem {
  return {
    id: row.id,
    listId: row.list_id,
    serviceName: row.service_name,
    quantity: row.quantity ?? undefined,
    linkedKeyword: row.linked_keyword ?? undefined,
    isLinked: row.is_linked === 1,
    notificationsEnabled: row.notifications_enabled === 1,
    priority: row.priority === "high" ? "high" : "normal",
    dueDate: row.due_date ?? undefined,
    isCompleted: row.is_completed === 1,
    createdAt: row.created_at,
  };
}

function managedTermInitializedKey(type: ManagedTermType) {
  return `managed_terms_initialized:${type}`;
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
