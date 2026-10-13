import * as SQLite from "expo-sqlite";
import type { DirectoryEntry, DirectoryEntryType } from "./directoryIndex";
import { APP_DATA_SCHEMA_SQL, getAppDatabaseAsync } from "./appDatabase";
import { LOCAL_SCOUT_DATABASE_NAME } from "./databaseConfig";
import { getCategoryDisplayLabel, getCategorySearchTerms } from "./categoryLabels";
import { distanceMeters, sanitizeCountryCode } from "./location";
import { getPlaceDirectoryCategoryTerms, getPlaceDirectoryTagTerms, getPlaceDisplayName, getPlaceSearchTerms } from "./placeLabels";
import { getPlacePhoneNumbers } from "./placePhones";
import { getTermCompactIdentityKey } from "./termFormatting";
import type { Place, PlaceDraft, PlaceLocation } from "../types/place";
import { readJson, writeJson } from "./storage";
import { deletePhotoFileIfUnreferenced, sweepUnreferencedPhotos } from "./photos";

export const PLACE_DATABASE_NAME = LOCAL_SCOUT_DATABASE_NAME;

const SCHEMA_VERSION = "1";
const PLACE_TERMS_REPAIR_META_KEY = "place_terms_repair:v4";
const DEFAULT_PAGE_SIZE = 80;
const MAX_PAGE_SIZE = 500;
const DEFAULT_MAP_PLACE_LIMIT = 1_000;
const MAX_MAP_PLACE_LIMIT = 10_000;

type PlaceRow = {
  id: string;
  payload_json?: string | null;
  added_manually?: number | null;
  needs_photo_verification?: number | null;
  name?: string | null;
  display_name?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  country_code?: string | null;
  phone_number?: string | null;
  phone_numbers_json?: string | null;
  working_hours_json?: string | null;
  personal_rating?: number | null;
  rating_quality?: number | null;
  rating_price?: number | null;
  personal_note?: string | null;
  public_note?: string | null;
  photos_json?: string | null;
  menu_photos_json?: string | null;
  categories_json?: string | null;
  keywords_json?: string | null;
  search_terms_json?: string | null;
  search_text?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type MapPlaceRow = PlaceRow;

type DirectoryTermRow = {
  term: string;
  type: DirectoryEntryType;
  count: number;
  latest_updated_at: string;
};

type CountRow = {
  count: number;
};

type QueryDirectoryPlacesOptions = {
  query?: string;
  category?: string;
  tags?: string[];
  letter?: string;
  language?: string;
  limit?: number;
  offset?: number;
};

type SearchOptions = {
  limit?: number;
  offset?: number;
};

export type MapViewportBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

type LoadMapPlacesOptions = {
  bounds?: MapViewportBounds;
  query?: string;
  limit?: number;
};

let initPromise: Promise<void> | undefined;

const PLACE_COLUMNS = [
  "id",
  "name",
  "display_name",
  "latitude",
  "longitude",
  "address",
  "country_code",
  "phone_number",
  "phone_numbers_json",
  "working_hours_json",
  "personal_rating",
  "rating_quality",
  "rating_price",
  "personal_note",
  "public_note",
  "photos_json",
  "menu_photos_json",
  "categories_json",
  "keywords_json",
  "search_terms_json",
  "search_text",
  "payload_json",
  "created_at",
  "updated_at",
];

const MAP_PLACE_COLUMNS = `
  id, name, display_name, latitude, longitude, address, country_code,
  phone_number, phone_numbers_json, photos_json, menu_photos_json,
  categories_json, keywords_json, created_at, updated_at,
  CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.addedManually') ELSE 0 END AS added_manually,
  CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.needsPhotoVerification') ELSE 0 END AS needs_photo_verification
`;

const PLACE_COLUMN_MIGRATIONS = [
  { name: "name", sql: "ALTER TABLE places ADD COLUMN name TEXT" },
  { name: "display_name", sql: "ALTER TABLE places ADD COLUMN display_name TEXT" },
  { name: "latitude", sql: "ALTER TABLE places ADD COLUMN latitude REAL" },
  { name: "longitude", sql: "ALTER TABLE places ADD COLUMN longitude REAL" },
  { name: "address", sql: "ALTER TABLE places ADD COLUMN address TEXT" },
  { name: "country_code", sql: "ALTER TABLE places ADD COLUMN country_code TEXT" },
  { name: "phone_number", sql: "ALTER TABLE places ADD COLUMN phone_number TEXT" },
  { name: "phone_numbers_json", sql: "ALTER TABLE places ADD COLUMN phone_numbers_json TEXT DEFAULT '[]'" },
  { name: "working_hours_json", sql: "ALTER TABLE places ADD COLUMN working_hours_json TEXT" },
  { name: "personal_rating", sql: "ALTER TABLE places ADD COLUMN personal_rating REAL" },
  { name: "rating_quality", sql: "ALTER TABLE places ADD COLUMN rating_quality REAL" },
  { name: "rating_price", sql: "ALTER TABLE places ADD COLUMN rating_price REAL" },
  { name: "personal_note", sql: "ALTER TABLE places ADD COLUMN personal_note TEXT" },
  { name: "public_note", sql: "ALTER TABLE places ADD COLUMN public_note TEXT" },
  { name: "photos_json", sql: "ALTER TABLE places ADD COLUMN photos_json TEXT DEFAULT '[]'" },
  { name: "menu_photos_json", sql: "ALTER TABLE places ADD COLUMN menu_photos_json TEXT DEFAULT '[]'" },
  { name: "categories_json", sql: "ALTER TABLE places ADD COLUMN categories_json TEXT DEFAULT '[]'" },
  { name: "keywords_json", sql: "ALTER TABLE places ADD COLUMN keywords_json TEXT DEFAULT '[]'" },
  { name: "search_terms_json", sql: "ALTER TABLE places ADD COLUMN search_terms_json TEXT DEFAULT '[]'" },
  { name: "search_text", sql: "ALTER TABLE places ADD COLUMN search_text TEXT DEFAULT ''" },
  { name: "payload_json", sql: "ALTER TABLE places ADD COLUMN payload_json TEXT" },
  { name: "created_at", sql: "ALTER TABLE places ADD COLUMN created_at TEXT" },
  { name: "updated_at", sql: "ALTER TABLE places ADD COLUMN updated_at TEXT" },
];

export async function ensurePlaceDatabase() {
  if (!initPromise) {
    initPromise = getPlaceDatabase()
      .then(async (db) => {
        await db.execAsync(`
          PRAGMA journal_mode = WAL;
          PRAGMA foreign_keys = ON;
          CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS places (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT,
            display_name TEXT NOT NULL,
            latitude REAL NOT NULL,
            longitude REAL NOT NULL,
            address TEXT,
            country_code TEXT,
            phone_number TEXT,
            phone_numbers_json TEXT NOT NULL,
            working_hours_json TEXT,
            personal_rating REAL,
            rating_quality REAL,
            rating_price REAL,
            personal_note TEXT,
            public_note TEXT,
            photos_json TEXT NOT NULL,
            menu_photos_json TEXT NOT NULL,
            categories_json TEXT NOT NULL,
            keywords_json TEXT NOT NULL,
            search_terms_json TEXT NOT NULL,
            search_text TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS place_terms (
            place_id TEXT NOT NULL,
            type TEXT NOT NULL,
            term TEXT NOT NULL,
            compact_term TEXT NOT NULL,
            search_text TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            PRIMARY KEY (place_id, type, compact_term),
            FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE CASCADE
          );
          CREATE TABLE IF NOT EXISTS place_photos (
            place_id TEXT NOT NULL,
            uri TEXT NOT NULL,
            PRIMARY KEY (place_id, uri),
            FOREIGN KEY (place_id) REFERENCES places(id) ON DELETE CASCADE
          );
          CREATE INDEX IF NOT EXISTS idx_place_photos_uri ON place_photos (uri);
          CREATE VIRTUAL TABLE IF NOT EXISTS place_search_fts USING fts5(
            search_text, display_name, content='places', content_rowid='rowid', tokenize='trigram'
          );
          CREATE TRIGGER IF NOT EXISTS place_search_insert AFTER INSERT ON places BEGIN
            INSERT INTO place_search_fts(rowid, search_text, display_name) VALUES (new.rowid, new.search_text, new.display_name);
          END;
          CREATE TRIGGER IF NOT EXISTS place_search_delete AFTER DELETE ON places BEGIN
            INSERT INTO place_search_fts(place_search_fts, rowid, search_text, display_name)
              VALUES ('delete', old.rowid, old.search_text, old.display_name);
          END;
          CREATE TRIGGER IF NOT EXISTS place_search_update AFTER UPDATE OF search_text, display_name ON places BEGIN
            INSERT INTO place_search_fts(place_search_fts, rowid, search_text, display_name)
              VALUES ('delete', old.rowid, old.search_text, old.display_name);
            INSERT INTO place_search_fts(rowid, search_text, display_name) VALUES (new.rowid, new.search_text, new.display_name);
          END;
          CREATE INDEX IF NOT EXISTS idx_place_terms_type_compact ON place_terms (type, compact_term);
          CREATE INDEX IF NOT EXISTS idx_place_terms_type_term ON place_terms (type, term COLLATE NOCASE);
          CREATE INDEX IF NOT EXISTS idx_place_terms_place_id ON place_terms (place_id);
          ${APP_DATA_SCHEMA_SQL}
        `);
        await ensurePlaceTableCompatibility(db);
        await db.execAsync(`
          CREATE INDEX IF NOT EXISTS idx_places_updated_at ON places (updated_at DESC);
          CREATE INDEX IF NOT EXISTS idx_places_display_name ON places (display_name COLLATE NOCASE);
          CREATE INDEX IF NOT EXISTS idx_places_lat_lng ON places (latitude, longitude);
          CREATE INDEX IF NOT EXISTS idx_places_search_text ON places (search_text);
        `);
        await initializePlaceSearchIndex(db);
        await backfillPlacePayloads(db);
        await rebuildMissingPlaceTerms(db);
        await backfillPlacePhotoReferences(db);
        await db.runAsync("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", ["schema_version", SCHEMA_VERSION]);
      })
      .catch((error) => {
        initPromise = undefined;
        throw error;
      });
  }
  return initPromise;
}

const LEGACY_PLACES_MIGRATION_KEY = "places_legacy_migration_completed";

// CR-03: migration is one-time and durable. A completed marker ensures that
// "database currently has zero places" (after the user deleted/cleared
// everything) is never mistaken for "fresh install, import legacy MMKV
// places again" — which resurrected deleted places on every hydration.
export function legacyPlacesMigrationCompleted(): boolean {
  return readJson<boolean>(LEGACY_PLACES_MIGRATION_KEY, false);
}

export function markLegacyPlacesMigrationCompleted(): void {
  writeJson(LEGACY_PLACES_MIGRATION_KEY, true);
}

// Called only by a deliberate factory reset (dataReset), where re-running
// legacy migration from a retained MMKV key would be intentional... but a
// factory reset also clears MMKV, so this is defensive symmetry.
export function resetLegacyPlacesMigrationMarker(): void {
  writeJson(LEGACY_PLACES_MIGRATION_KEY, false);
}

export async function migrateLegacyPlacesToDatabase(legacyPlaces: Place[]) {
  await ensurePlaceDatabase();
  // The database having data already implies migration is irrelevant; the
  // completed marker keeps a post-clear empty database from re-importing.
  if (legacyPlacesMigrationCompleted()) {
    return await countPlacesInDatabase();
  }
  const count = await countPlacesInDatabase();
  if (count > 0) {
    // Non-empty database: treat migration as implicitly done so a later
    // clear does not resurrect legacy data.
    markLegacyPlacesMigrationCompleted();
    return count;
  }
  if (legacyPlaces.length === 0) {
    // Nothing to import, but record that the legacy source was evaluated so
    // it is not re-read on every hydration.
    markLegacyPlacesMigrationCompleted();
    return 0;
  }
  await replaceAllPlacesInDatabase(legacyPlaces);
  // Marker is recorded only after the migration write succeeds (CR-03): a
  // failed migration stays recoverable on the next hydration.
  markLegacyPlacesMigrationCompleted();
  return legacyPlaces.length;
}

export async function countPlacesInDatabase() {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const row = await db.getFirstAsync<CountRow>("SELECT COUNT(*) AS count FROM places");
  return Number(row?.count) || 0;
}

export async function getPlaceFromDatabase(id: string) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const row = await db.getFirstAsync<PlaceRow>(`SELECT ${selectPlaceColumns()} FROM places WHERE id = ?`, [id]);
  return row ? rowToPlace(row) : undefined;
}

export async function loadPlacesPageFromDatabase(limit = DEFAULT_PAGE_SIZE, offset = 0, maxLimit = MAX_PAGE_SIZE) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const rows = await db.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns()}
     FROM places
     ORDER BY updated_at DESC
     LIMIT ? OFFSET ?`,
    [safeLimit(limit, maxLimit), Math.max(0, offset)]
  );
  return rows.map(rowToPlace);
}

export async function loadAllPlacesFromDatabase(limit?: number) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  if (limit === undefined) {
    const rows = await db.getAllAsync<PlaceRow>(
      `SELECT ${selectPlaceColumns()}
       FROM places
       ORDER BY updated_at DESC`,
      []
    );
    return rows.map(rowToPlace);
  }
  const rows = await db.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns()}
     FROM places
     ORDER BY updated_at DESC
     LIMIT ?`,
    [safeLimit(limit)]
  );
  return rows.map(rowToPlace);
}

export async function upsertPlaceInDatabase(place: Place, managedCategories: string[] = [], managedTags: string[] = []) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const normalized = preparePlaceForDatabase(place, managedCategories);
  await db.withExclusiveTransactionAsync(async (txn) => {
    await writePlace(txn, normalized);
    await writePlaceTerms(txn, normalized, managedCategories, managedTags);
  });
  return normalized;
}

export async function updatePlacePrivateFieldsInDatabase(place: Place) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const normalized = preparePlaceForDatabase(place);
  await db.runAsync(
    `UPDATE places
     SET personal_rating = ?,
         rating_quality = ?,
         rating_price = ?,
         personal_note = ?,
         public_note = ?,
         payload_json = ?,
         updated_at = ?
     WHERE id = ?`,
    [
      normalized.personalRating ?? null,
      normalized.ratingQuality ?? null,
      normalized.ratingPrice ?? null,
      normalized.personalNote ?? null,
      normalized.publicNote ?? null,
      JSON.stringify(normalized),
      normalized.updatedAt,
      normalized.id,
    ]
  );
  return normalized;
}

export async function upsertPlacesInDatabase(places: Place[], managedCategories: string[] = [], managedTags: string[] = []) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const place of places) {
      const normalized = preparePlaceForDatabase(place, managedCategories);
      await writePlace(txn, normalized);
      await writePlaceTerms(txn, normalized, managedCategories, managedTags);
    }
  });
}

export async function replaceAllPlacesInDatabase(
  places: Place[],
  managedCategories: string[] = [],
  managedTags: string[] = [],
  onCommitted?: () => void
) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync("DELETE FROM place_terms");
    await txn.runAsync("DELETE FROM places");
    for (const place of places) {
      const normalized = preparePlaceForDatabase(place, managedCategories);
      await writePlace(txn, normalized);
      await writePlaceTerms(txn, normalized, managedCategories, managedTags);
    }
  });
  onCommitted?.();
  // CR-03: any whole-dataset replacement (restore/import) implies the legacy
  // MMKV source is superseded; mark migration complete so a subsequent
  // empty database cannot resurrect legacy places.
  markLegacyPlacesMigrationCompleted();
  // CR-29: sweep photo files no longer referenced by any place after the
  // dataset replacement (dropped places' photos must not linger forever).
  const referenced = new Set<string>();
  for (const place of places) {
    for (const uri of [...(place.photos ?? []), ...(place.menuPhotos ?? [])]) {
      referenced.add(uri);
    }
  }
  await sweepUnreferencedPhotos(referenced);
}

export async function clearAllPlacesFromDatabase() {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync("DELETE FROM place_terms");
    await txn.runAsync("DELETE FROM places");
  });
  // CR-03: clearing must not look like a fresh install to the legacy
  // migration on the next hydration.
  markLegacyPlacesMigrationCompleted();
}

function safeParseStringArray(value: string | null): string[] {
  if (!value) {
    return [];
  }
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((uri): uri is string => typeof uri === "string") : [];
  } catch {
    return [];
  }
}

export async function cleanupUnreferencedPlacePhotos() {
  const db = await getPlaceDatabase();
  const rows = await db.getAllAsync<{ photos_json: string | null; menu_photos_json: string | null }>(
    "SELECT photos_json, menu_photos_json FROM places"
  );
  const referenced = new Set<string>();
  for (const row of rows) {
    for (const uri of [...safeParseStringArray(row.photos_json), ...safeParseStringArray(row.menu_photos_json)]) referenced.add(uri);
  }
  await sweepUnreferencedPhotos(referenced);
}

export async function deletePlaceFromDatabase(id: string) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const unreferenced: string[] = [];
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync<{ photos_json: string | null; menu_photos_json: string | null }>(
      "SELECT photos_json, menu_photos_json FROM places WHERE id = ?",
      [id]
    );
    if (!row) return;
    await txn.runAsync("DELETE FROM places WHERE id = ?", [id]);
    for (const uri of new Set([...safeParseStringArray(row.photos_json), ...safeParseStringArray(row.menu_photos_json)])) {
      const reference = await txn.getFirstAsync<{ present: number }>("SELECT 1 AS present FROM place_photos WHERE uri = ? LIMIT 1", [uri]);
      if (!reference) unreferenced.push(uri);
    }
  });
  for (const uri of unreferenced) deletePhotoFileIfUnreferenced(uri);
}

function placeSearchPredicate(query: string, alias = "") {
  const prefix = alias ? `${alias}.` : "";
  // FTS5's trigram index can accelerate a LIKE containing three literal
  // characters. Keep the original predicate for short and wildcard queries.
  if (!/[^%_]{3}/u.test(query)) {
    return `(${prefix}search_text LIKE ? OR ${prefix}display_name LIKE ?)`;
  }
  return `(${prefix}rowid IN (
    SELECT rowid FROM place_search_fts WHERE search_text LIKE ?
    UNION SELECT rowid FROM place_search_fts WHERE display_name LIKE ?
  ))`;
}

export async function searchPlacesInDatabase(keyword: string, options: SearchOptions = {}) {
  const query = keyword.trim().toLocaleLowerCase();
  if (!query) {
    return [];
  }
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const rows = await db.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns()}
     FROM places
     WHERE ${placeSearchPredicate(query)}
     ORDER BY updated_at DESC
     LIMIT ? OFFSET ?`,
    [`%${query}%`, `%${query}%`, safeLimit(options.limit), Math.max(0, options.offset ?? 0)]
  );
  return rows.map(rowToPlace);
}

export async function loadDirectoryEntriesFromPlaceDatabase(language: string, type?: DirectoryEntryType) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const rows = await db.getAllAsync<DirectoryTermRow>(
    `SELECT
       pt.term AS term,
       pt.type AS type,
       COUNT(DISTINCT pt.place_id) AS count,
       MAX(pt.updated_at) AS latest_updated_at
     FROM place_terms pt
     INNER JOIN places p ON p.id = pt.place_id
     ${type ? "WHERE pt.type = ?" : ""}
     GROUP BY pt.type, pt.compact_term
     ORDER BY CASE pt.type WHEN 'category' THEN 0 ELSE 1 END ASC, pt.term COLLATE NOCASE ASC`,
    type ? [type] : []
  );

  return rows.map((row) => termRowToDirectoryEntry(row, language === "ar" ? "ar" : "en"));
}

export async function queryDirectoryPlacesFromDatabase(options: QueryDirectoryPlacesOptions) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const where: string[] = [];
  const params: (string | number)[] = [];
  const query = options.query?.trim().toLocaleLowerCase();
  if (query) {
    where.push(placeSearchPredicate(query, "p"));
    params.push(`%${query}%`, `%${query}%`);
  }
  if (options.category) {
    where.push("EXISTS (SELECT 1 FROM place_terms pc WHERE pc.place_id = p.id AND pc.type = 'category' AND pc.compact_term = ?)");
    params.push(getTermCompactIdentityKey(options.category));
  }
  for (const tag of options.tags ?? []) {
    where.push("EXISTS (SELECT 1 FROM place_terms pt WHERE pt.place_id = p.id AND pt.type = 'tag' AND pt.compact_term = ?)");
    params.push(getTermCompactIdentityKey(tag));
  }
  if (options.letter) {
    where.push("UPPER(SUBSTR(p.display_name, 1, 1)) = ?");
    params.push(options.letter.toLocaleUpperCase());
  }

  const rows = await db.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns("p")}
     FROM places p
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     ORDER BY p.display_name COLLATE NOCASE ASC, p.updated_at DESC
     LIMIT ? OFFSET ?`,
    [...params, safeLimit(options.limit), Math.max(0, options.offset ?? 0)]
  );
  if (rows.length === 0 && where.length === 0 && !options.offset) {
    const fallbackRows = await db.getAllAsync<PlaceRow>(
      `SELECT ${selectPlaceColumns()}
       FROM places
       ORDER BY updated_at DESC
       LIMIT ?`,
      [safeLimit(options.limit)]
    );
    return fallbackRows.map(rowToPlace);
  }
  return rows.map(rowToPlace);
}

export async function loadNearbyPlacesFromDatabase(center: PlaceLocation, radiusMeters: number, limit = 200) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const latDelta = radiusMeters / 111_320;
  const lonDelta = radiusMeters / Math.max(1, 111_320 * Math.cos((center.latitude * Math.PI) / 180));
  // CR-17: fetch ALL bounding-box candidates (recency must not cut the
  // candidate set before distance ranking), then radius-filter and distance-
  // sort, and only then apply the caller's limit. Bounding-box corners
  // outside the circle are dropped by the radius filter.
  const rows = await db.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns()}
     FROM places
     WHERE latitude BETWEEN ? AND ?
       AND longitude BETWEEN ? AND ?`,
    [center.latitude - latDelta, center.latitude + latDelta, center.longitude - lonDelta, center.longitude + lonDelta]
  );
  return rows
    .map(rowToPlace)
    .map((place) => ({ place, distance: distanceMeters(center, place.location) }))
    .filter((entry) => entry.distance <= radiusMeters)
    .sort((a, b) => a.distance - b.distance)
    .map((entry) => entry.place)
    .slice(0, safeLimit(limit, 1000));
}

export async function hasUnverifiedManualPlacesInDatabase() {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const row = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM places WHERE CASE WHEN json_valid(payload_json)
     THEN json_extract(payload_json, '$.needsPhotoVerification') ELSE 0 END = 1 LIMIT 1`
  );
  return Boolean(row);
}

export async function loadMapPlacesFromDatabase(options: LoadMapPlacesOptions = {}) {
  const cleanQuery = options.query?.trim();
  if (cleanQuery) {
    return searchMapPlacesInDatabase(cleanQuery, { limit: options.limit ?? 600 });
  }
  if (options.bounds) {
    return loadMapPlacesInBoundsFromDatabase(options.bounds, options.limit ?? MAX_MAP_PLACE_LIMIT);
  }
  return loadMapPlacesPageFromDatabase(DEFAULT_MAP_PLACE_LIMIT, 0);
}

export async function loadPlacesInBoundsFromDatabase(bounds: MapViewportBounds, limit = MAX_MAP_PLACE_LIMIT) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const expandedBounds = expandMapBounds(bounds);
  const where: string[] = ["latitude BETWEEN ? AND ?"];
  const params: (number | string)[] = [expandedBounds.south, expandedBounds.north];
  if (expandedBounds.west <= expandedBounds.east) {
    where.push("longitude BETWEEN ? AND ?");
    params.push(expandedBounds.west, expandedBounds.east);
  } else {
    where.push("(longitude >= ? OR longitude <= ?)");
    params.push(expandedBounds.west, expandedBounds.east);
  }
  const rows = await db.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns()}
     FROM places
     WHERE ${where.join(" AND ")}
     ORDER BY updated_at DESC
     LIMIT ?`,
    [...params, safeLimit(limit, MAX_MAP_PLACE_LIMIT)]
  );
  return rows.map(rowToPlace);
}

async function loadMapPlacesPageFromDatabase(limit = DEFAULT_MAP_PLACE_LIMIT, offset = 0) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const rows = await db.getAllAsync<MapPlaceRow>(
    `SELECT ${MAP_PLACE_COLUMNS}
     FROM places
     ORDER BY updated_at DESC
     LIMIT ? OFFSET ?`,
    [safeLimit(limit, DEFAULT_MAP_PLACE_LIMIT), Math.max(0, offset)]
  );
  return rows.map(mapRowToPlace);
}

async function searchMapPlacesInDatabase(keyword: string, options: SearchOptions = {}) {
  const query = keyword.trim().toLocaleLowerCase();
  if (!query) {
    return [];
  }
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const rows = await db.getAllAsync<MapPlaceRow>(
    `SELECT ${MAP_PLACE_COLUMNS}
     FROM places
     WHERE ${placeSearchPredicate(query)}
     ORDER BY updated_at DESC
     LIMIT ? OFFSET ?`,
    [`%${query}%`, `%${query}%`, safeLimit(options.limit, 600), Math.max(0, options.offset ?? 0)]
  );
  return rows.map(mapRowToPlace);
}

async function loadMapPlacesInBoundsFromDatabase(bounds: MapViewportBounds, limit = MAX_MAP_PLACE_LIMIT) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  const expandedBounds = expandMapBounds(bounds);
  const where: string[] = ["latitude BETWEEN ? AND ?"];
  const params: (number | string)[] = [expandedBounds.south, expandedBounds.north];
  if (expandedBounds.west <= expandedBounds.east) {
    where.push("longitude BETWEEN ? AND ?");
    params.push(expandedBounds.west, expandedBounds.east);
  } else {
    where.push("(longitude >= ? OR longitude <= ?)");
    params.push(expandedBounds.west, expandedBounds.east);
  }
  const rows = await db.getAllAsync<MapPlaceRow>(
    `SELECT ${MAP_PLACE_COLUMNS}
     FROM places
     WHERE ${where.join(" AND ")}
     ORDER BY updated_at DESC
     LIMIT ?`,
    [...params, safeLimit(limit, MAX_MAP_PLACE_LIMIT)]
  );
  return rows.map(mapRowToPlace);
}

export async function exportPlaceDatabaseSnapshot(maxBytes?: number) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  // Checkpointing only shrinks the file; a handle that refuses it can still
  // serialize, so a failure here must not cost the user their backup.
  await db.execAsync("PRAGMA wal_checkpoint(PASSIVE);").catch((error) => {
    console.error("[backup] wal checkpoint failed:", error);
  });
  if (maxBytes !== undefined) {
    const declaredBytes = await readDeclaredDatabaseBytes(db).catch((error) => {
      console.error("[backup] database size probe failed:", error);
      return undefined;
    });
    if (declaredBytes !== undefined && declaredBytes > maxBytes) throw new Error("BACKUP_TOO_LARGE");
  }
  // A WAL-mode image carries the WAL flag in its header (file-format byte 18),
  // so a copy deserialized from it still believes a -wal sidecar exists and
  // every statement against it fails with SQLITE_CANTOPEN. That is why the
  // snapshot could be written but never read back, and why restoring one would
  // fail the same way. Serializing under the rollback journal produces a
  // self-contained image the read-back and the restore path can both open.
  const journal = await db.getFirstAsync<{ journal_mode: string }>("PRAGMA journal_mode").catch(() => undefined);
  const restoringWal = (journal?.journal_mode ?? "").toLowerCase() === "wal";
  if (restoringWal) {
    await db.execAsync("PRAGMA journal_mode = DELETE;").catch((error) => {
      console.error("[backup] could not leave WAL for the snapshot:", error);
    });
  }
  try {
    const bytes = await db.serializeAsync("main").catch((error) => {
      console.error("[backup] snapshot: serializeAsync failed:", error);
      throw error;
    });
    if (maxBytes !== undefined && bytes.byteLength > maxBytes) throw new Error("BACKUP_TOO_LARGE");
    return bytes;
  } finally {
    // The app keeps running in WAL either way.
    if (restoringWal) {
      await db.execAsync("PRAGMA journal_mode = WAL;").catch((error) => {
        console.error("[backup] could not restore WAL after the snapshot:", error);
      });
    }
  }
}

/**
 * Size the database from its page counters before serializing it.
 * Returns undefined when the handle cannot answer (an unreadable probe is not
 * proof of an oversized database — the exact post-serialization check still
 * runs), instead of failing a backup the user asked for.
 */
async function readDeclaredDatabaseBytes(db: SQLite.SQLiteDatabase) {
  const count = await db.getFirstAsync<{ page_count: number }>("PRAGMA page_count");
  const size = await db.getFirstAsync<{ page_size: number }>("PRAGMA page_size");
  if (!count?.page_count || !size?.page_size) {
    return undefined;
  }
  return count.page_count * size.page_size;
}

export async function readPlacesFromDatabaseSnapshot(bytes: Uint8Array) {
  const snapshotDb = await SQLite.deserializeDatabaseAsync(bytes, { finalizeUnusedStatementsBeforeClosing: false });
  try {
    const rows = await snapshotDb.getAllAsync<PlaceRow>(
      `SELECT ${selectPlaceColumns()}
         FROM places
         ORDER BY updated_at DESC`,
      []
    );
    return rows.map(rowToPlace);
  } finally {
    // CR-09: temporary deserialized handle must be closed on every path.
    await snapshotDb.closeAsync();
  }
}

export function prepareDraftForDatabase(draft: PlaceDraft, now = new Date().toISOString()): Place {
  const phoneNumbers = getPlacePhoneNumbers(draft);
  return preparePlaceForDatabase({
    ...draft,
    id: draft.id ?? "",
    name: draft.name?.trim() || undefined,
    photos: draft.photos ?? [],
    menuPhotos: draft.menuPhotos ?? [],
    keywords: draft.keywords ?? [],
    categories: draft.categories ?? [],
    phoneNumber: phoneNumbers[0],
    phoneNumbers,
    createdAt: now,
    updatedAt: now,
  });
}

export function preparePlaceForDatabase(place: Place, managedCategories: string[] = []): Place {
  const phoneNumbers = getPlacePhoneNumbers(place);
  const keywords = uniqueClean(place.keywords ?? []);
  const categories = uniqueClean(place.categories ?? []);
  const normalized: Place = {
    ...place,
    name: place.name?.trim() || undefined,
    photos: Array.isArray(place.photos) ? place.photos.filter(Boolean) : [],
    menuPhotos: Array.isArray(place.menuPhotos) ? place.menuPhotos.filter(Boolean) : [],
    location: {
      latitude: Number.isFinite(place.location.latitude) ? place.location.latitude : 30.0444,
      longitude: Number.isFinite(place.location.longitude) ? place.location.longitude : 31.2357,
      address: place.location.address?.trim() || undefined,
      countryCode: sanitizeCountryCode(place.location.countryCode),
    },
    keywords,
    categories,
    phoneNumber: phoneNumbers[0],
    phoneNumbers,
    workingHours: place.workingHours,
    ratingQuality: clampRating(place.ratingQuality),
    ratingPrice: clampRating(place.ratingPrice),
    personalRating: clampRating(place.personalRating),
  };
  const searchTerms = getPlaceSearchTerms(normalized, managedCategories);
  normalized.searchTerms = searchTerms;
  normalized.searchText = searchTerms.join(" ").toLocaleLowerCase();
  return normalized;
}

async function getPlaceDatabase() {
  return getAppDatabaseAsync();
}

function selectPlaceColumns(alias?: string) {
  const prefix = alias ? `${alias}.` : "";
  return PLACE_COLUMNS.map((column) => `${prefix}${column}`).join(", ");
}

type TableInfoRow = {
  name: string;
};

async function ensurePlaceTableCompatibility(db: SQLite.SQLiteDatabase) {
  const columns = await db.getAllAsync<TableInfoRow>("PRAGMA table_info(places)");
  const columnNames = new Set(columns.map((column) => column.name));
  for (const migration of PLACE_COLUMN_MIGRATIONS) {
    if (!columnNames.has(migration.name)) {
      await db.execAsync(migration.sql);
    }
  }
}

async function backfillPlacePayloads(db: SQLite.SQLiteDatabase) {
  // CR-21: batch to completion. A single 1,000-row pass left larger migrated
  // datasets permanently un-backfilled; loop until an empty batch.
  while (true) {
    const rows = await db.getAllAsync<PlaceRow>(
      `SELECT ${selectPlaceColumns()}
       FROM places
       WHERE payload_json IS NULL OR payload_json = ''
       LIMIT 1000`
    );
    if (rows.length === 0) {
      return;
    }
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const row of rows) {
        const place = preparePlaceForDatabase(mapRowToPlace(row));
        await writePlace(txn, place);
        await writePlaceTerms(txn, place);
      }
    });
  }
}

async function rebuildMissingPlaceTerms(db: SQLite.SQLiteDatabase) {
  const repairComplete = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = ?", [PLACE_TERMS_REPAIR_META_KEY]);
  if (repairComplete?.value === "1") {
    return;
  }

  // Older database sessions could leave term rows behind when foreign key
  // cascades were unavailable. Remove them so Directory counts only include
  // places its result query can actually show.
  await db.runAsync(
    `DELETE FROM place_terms
     WHERE NOT EXISTS (SELECT 1 FROM places p WHERE p.id = place_terms.place_id)`
  );

  // Advance by primary key even when a place legitimately produces no terms.
  // v3 also revisits databases incorrectly marked complete by the old repair.
  let afterId: string | null = null;
  while (true) {
    const rows: PlaceRow[] = await db.getAllAsync<PlaceRow>(
      `SELECT ${selectPlaceColumns("p")} FROM places p
       WHERE (? IS NULL OR p.id > ?)
         AND NOT EXISTS (SELECT 1 FROM place_terms pt WHERE pt.place_id = p.id)
       ORDER BY p.id ASC LIMIT 1000`,
      [afterId, afterId]
    );
    if (rows.length === 0) break;
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const row of rows) await writePlaceTerms(txn, rowToPlace(row));
    });
    afterId = rows[rows.length - 1].id;
  }

  await db.runAsync("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", [PLACE_TERMS_REPAIR_META_KEY, "1"]);
}

async function backfillPlacePhotoReferences(db: SQLite.SQLiteDatabase) {
  const key = "place_photo_references_v1";
  const complete = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = ?", [key]);
  if (complete?.value === "1") return;
  let afterId = "";
  while (true) {
    const rows = await db.getAllAsync<{ id: string; photos_json: string | null; menu_photos_json: string | null }>(
      "SELECT id, photos_json, menu_photos_json FROM places WHERE id > ? ORDER BY id LIMIT 500",
      [afterId]
    );
    if (!rows.length) break;
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const row of rows) {
        for (const uri of new Set([...safeParseStringArray(row.photos_json), ...safeParseStringArray(row.menu_photos_json)])) {
          await txn.runAsync("INSERT OR IGNORE INTO place_photos (place_id, uri) VALUES (?, ?)", [row.id, uri]);
        }
      }
    });
    afterId = rows[rows.length - 1].id;
  }
  await db.runAsync("INSERT OR REPLACE INTO meta (key, value) VALUES (?, '1')", [key]);
}

async function initializePlaceSearchIndex(db: SQLite.SQLiteDatabase) {
  const key = "place_search_fts_trigram_v1";
  const complete = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = ?", [key]);
  if (complete?.value === "1") return;
  await db.runAsync("INSERT INTO place_search_fts(place_search_fts) VALUES ('rebuild')");
  await db.runAsync("INSERT OR REPLACE INTO meta (key, value) VALUES (?, '1')", [key]);
}

export async function writePlace(db: SQLite.SQLiteDatabase, place: Place) {
  const displayName = getPlaceDisplayName(place, "");
  await db.runAsync(
    `INSERT INTO places (
      id, name, display_name, latitude, longitude, address, country_code,
      phone_number, phone_numbers_json, working_hours_json, personal_rating,
      rating_quality, rating_price, personal_note, public_note, photos_json, menu_photos_json,
      categories_json, keywords_json, search_terms_json, search_text, payload_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET ${PLACE_COLUMNS.filter((column) => column !== "id")
      .map((column) => `${column} = excluded.${column}`)
      .join(", ")}`,
    [
      place.id,
      place.name ?? null,
      displayName,
      place.location.latitude,
      place.location.longitude,
      place.location.address ?? null,
      place.location.countryCode ?? null,
      place.phoneNumber ?? null,
      JSON.stringify(place.phoneNumbers ?? []),
      place.workingHours ? JSON.stringify(place.workingHours) : null,
      place.personalRating ?? null,
      place.ratingQuality ?? null,
      place.ratingPrice ?? null,
      place.personalNote ?? null,
      place.publicNote ?? null,
      JSON.stringify(place.photos ?? []),
      JSON.stringify(place.menuPhotos ?? []),
      JSON.stringify(place.categories ?? []),
      JSON.stringify(place.keywords ?? []),
      JSON.stringify(place.searchTerms ?? []),
      place.searchText ?? "",
      JSON.stringify(place),
      place.createdAt,
      place.updatedAt,
    ]
  );
  await db.runAsync("DELETE FROM place_photos WHERE place_id = ?", [place.id]);
  for (const uri of new Set([...(place.photos ?? []), ...(place.menuPhotos ?? [])])) {
    await db.runAsync("INSERT INTO place_photos (place_id, uri) VALUES (?, ?)", [place.id, uri]);
  }
}

export async function writePlaceTerms(
  db: SQLite.SQLiteDatabase,
  place: Place,
  managedCategories: string[] = [],
  managedTags: string[] = []
) {
  await db.runAsync("DELETE FROM place_terms WHERE place_id = ?", [place.id]);
  const categoryTerms = getPlaceDirectoryCategoryTerms(place, managedCategories);
  const categoryLabelKeys = new Set(categoryTerms.map((term) => getTermCompactIdentityKey(term)));
  for (const term of categoryTerms) {
    await writePlaceTerm(db, place, "category", term);
  }
  for (const term of getPlaceDirectoryTagTerms(place, managedTags)) {
    if (categoryLabelKeys.has(getTermCompactIdentityKey(term))) {
      continue;
    }
    await writePlaceTerm(db, place, "tag", term);
  }
}

async function writePlaceTerm(db: SQLite.SQLiteDatabase, place: Place, type: DirectoryEntryType, term: string) {
  const searchText = getCategorySearchTerms(term).join(" ").toLocaleLowerCase();
  await db.runAsync(
    `INSERT OR REPLACE INTO place_terms
      (place_id, type, term, compact_term, search_text, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [place.id, type, term, getTermCompactIdentityKey(term), searchText, place.updatedAt]
  );
}

function termRowToDirectoryEntry(row: DirectoryTermRow, language: string): DirectoryEntry {
  const label = getCategoryDisplayLabel(row.term, language);
  const searchTerms = getCategorySearchTerms(row.term);
  return {
    keyword: row.term,
    type: row.type,
    label,
    searchTerms,
    count: Number(row.count) || 0,
    latestUpdatedAt: row.latest_updated_at ?? "",
  };
}

function rowToPlace(row: PlaceRow) {
  const payload = row.payload_json?.trim();
  if (!payload) {
    return preparePlaceForDatabase(mapRowToPlace(row));
  }
  try {
    const parsed = JSON.parse(payload) as Place;
    return preparePlaceForDatabase(parsed);
  } catch {
    return preparePlaceForDatabase(mapRowToPlace(row));
  }
}

function mapRowToPlace(row: MapPlaceRow): Place {
  const phoneNumbers = parseStringArray(row.phone_numbers_json ?? undefined);
  const createdAt = row.created_at ?? row.updated_at ?? new Date(0).toISOString();
  const updatedAt = row.updated_at ?? row.created_at ?? createdAt;
  return {
    id: row.id,
    name: row.name?.trim() || row.display_name?.trim() || undefined,
    addedManually: row.added_manually === 1,
    needsPhotoVerification: row.needs_photo_verification === 1,
    photos: parseStringArray(row.photos_json ?? undefined),
    menuPhotos: parseStringArray(row.menu_photos_json ?? undefined),
    location: {
      latitude: Number.isFinite(row.latitude) ? Number(row.latitude) : 30.0444,
      longitude: Number.isFinite(row.longitude) ? Number(row.longitude) : 31.2357,
      address: row.address?.trim() || undefined,
      countryCode: sanitizeCountryCode(row.country_code ?? undefined),
    },
    keywords: parseStringArray(row.keywords_json ?? undefined),
    categories: parseStringArray(row.categories_json ?? undefined),
    phoneNumber: row.phone_number?.trim() || phoneNumbers[0],
    phoneNumbers,
    workingHours: parseWorkingHours(row.working_hours_json),
    personalRating: clampRating(row.personal_rating ?? undefined),
    ratingQuality: clampRating(row.rating_quality ?? undefined),
    ratingPrice: clampRating(row.rating_price ?? undefined),
    personalNote: row.personal_note?.trim() || undefined,
    publicNote: row.public_note?.trim() || undefined,
    searchTerms: parseStringArray(row.search_terms_json ?? undefined),
    searchText: row.search_text?.trim() || undefined,
    createdAt,
    updatedAt,
  };
}

function parseStringArray(value?: string) {
  if (!value) {
    return [];
  }
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function parseWorkingHours(value?: string | null) {
  if (!value) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") {
      return undefined;
    }
    const open = typeof parsed.open === "string" ? parsed.open : undefined;
    const close = typeof parsed.close === "string" ? parsed.close : undefined;
    return open || close ? { open, close } : undefined;
  } catch {
    return undefined;
  }
}

function uniqueClean(values: string[]) {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function expandMapBounds(bounds: MapViewportBounds, paddingRatio = 0.32): MapViewportBounds {
  const south = Math.min(bounds.south, bounds.north);
  const north = Math.max(bounds.south, bounds.north);
  const rawWest = clampLongitude(bounds.west);
  const rawEast = clampLongitude(bounds.east);
  const latPadding = Math.max(0.002, (north - south) * paddingRatio);
  const crossesAntimeridian = rawWest > rawEast;
  const lonSpan = crossesAntimeridian ? 360 - rawWest + rawEast : rawEast - rawWest;
  if (lonSpan >= 300) {
    return {
      south: Math.max(-85, south - latPadding),
      north: Math.min(85, north + latPadding),
      west: -180,
      east: 180,
    };
  }
  const lonPadding = Math.max(0.002, lonSpan * paddingRatio);
  return {
    south: Math.max(-85, south - latPadding),
    north: Math.min(85, north + latPadding),
    west: clampLongitude(rawWest - lonPadding),
    east: clampLongitude(rawEast + lonPadding),
  };
}

function clampLongitude(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  let longitude = value;
  while (longitude < -180) longitude += 360;
  while (longitude > 180) longitude -= 360;
  return longitude;
}

function safeLimit(limit = DEFAULT_PAGE_SIZE, max = MAX_PAGE_SIZE) {
  return Math.min(max, Math.max(1, Math.floor(limit)));
}

function clampRating(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) {
    return undefined;
  }
  return Math.min(5, Math.max(0, value));
}
