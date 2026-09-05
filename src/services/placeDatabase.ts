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

export const PLACE_DATABASE_NAME = LOCAL_SCOUT_DATABASE_NAME;

const SCHEMA_VERSION = "1";
const PLACE_TERMS_REPAIR_META_KEY = "place_terms_repair:v2";
const DEFAULT_PAGE_SIZE = 80;
const MAX_PAGE_SIZE = 500;
const DEFAULT_MAP_PLACE_LIMIT = 1_000;
const MAX_MAP_PLACE_LIMIT = 10_000;

type PlaceRow = {
  id: string;
  payload_json?: string | null;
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
  place_ids_json?: string;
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
  categories_json, keywords_json, created_at, updated_at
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
        await backfillPlacePayloads(db);
        await rebuildMissingPlaceTerms(db);
        await db.runAsync("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", ["schema_version", SCHEMA_VERSION]);
      })
      .catch((error) => {
        initPromise = undefined;
        throw error;
      });
  }
  return initPromise;
}

export async function migrateLegacyPlacesToDatabase(legacyPlaces: Place[]) {
  await ensurePlaceDatabase();
  const count = await countPlacesInDatabase();
  if (count > 0 || legacyPlaces.length === 0) {
    return count;
  }
  await replaceAllPlacesInDatabase(legacyPlaces);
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

export async function replaceAllPlacesInDatabase(places: Place[], managedCategories: string[] = [], managedTags: string[] = []) {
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
}

export async function clearAllPlacesFromDatabase() {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync("DELETE FROM place_terms");
    await txn.runAsync("DELETE FROM places");
  });
}

export async function deletePlaceFromDatabase(id: string) {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  await db.runAsync("DELETE FROM places WHERE id = ?", [id]);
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
     WHERE search_text LIKE ? OR display_name LIKE ?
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
       MAX(pt.updated_at) AS latest_updated_at,
       '[' || GROUP_CONCAT('"' || REPLACE(pt.place_id, '"', '""') || '"') || ']' AS place_ids_json
     FROM place_terms pt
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
    where.push("(p.search_text LIKE ? OR p.display_name LIKE ?)");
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
  const rows = await db.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns()}
     FROM places
     WHERE latitude BETWEEN ? AND ?
       AND longitude BETWEEN ? AND ?
     ORDER BY updated_at DESC
     LIMIT ?`,
    [
      center.latitude - latDelta,
      center.latitude + latDelta,
      center.longitude - lonDelta,
      center.longitude + lonDelta,
      safeLimit(limit, 1000),
    ]
  );
  return rows
    .map(rowToPlace)
    .map((place) => ({ place, distance: distanceMeters(center, place.location) }))
    .filter((entry) => entry.distance <= radiusMeters)
    .sort((a, b) => a.distance - b.distance)
    .map((entry) => entry.place);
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
     WHERE search_text LIKE ? OR display_name LIKE ?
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

export async function exportPlaceDatabaseSnapshot() {
  await ensurePlaceDatabase();
  const db = await getPlaceDatabase();
  await db.execAsync("PRAGMA wal_checkpoint(PASSIVE);");
  return db.serializeAsync("main");
}

export async function readPlacesFromDatabaseSnapshot(bytes: Uint8Array) {
  const snapshotDb = await SQLite.deserializeDatabaseAsync(bytes);
  const rows = await snapshotDb.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns()}
       FROM places
       ORDER BY updated_at DESC`,
    []
  );
  return rows.map(rowToPlace);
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

async function rebuildMissingPlaceTerms(db: SQLite.SQLiteDatabase) {
  const repairComplete = await db.getFirstAsync<{ value: string }>("SELECT value FROM meta WHERE key = ?", [PLACE_TERMS_REPAIR_META_KEY]);
  if (repairComplete?.value === "1") {
    return;
  }

  const rows = await db.getAllAsync<PlaceRow>(
    `SELECT ${selectPlaceColumns("p")}
     FROM places p
     WHERE NOT EXISTS (SELECT 1 FROM place_terms pt WHERE pt.place_id = p.id)
     LIMIT 1000`
  );
  if (rows.length > 0) {
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const row of rows) {
        await writePlaceTerms(txn, rowToPlace(row));
      }
    });
  }
  await db.runAsync("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", [PLACE_TERMS_REPAIR_META_KEY, "1"]);
}

async function writePlace(db: SQLite.SQLiteDatabase, place: Place) {
  const displayName = getPlaceDisplayName(place, "");
  await db.runAsync(
    `INSERT OR REPLACE INTO places (
      id, name, display_name, latitude, longitude, address, country_code,
      phone_number, phone_numbers_json, working_hours_json, personal_rating,
      rating_quality, rating_price, personal_note, public_note, photos_json, menu_photos_json,
      categories_json, keywords_json, search_terms_json, search_text, payload_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
}

async function writePlaceTerms(db: SQLite.SQLiteDatabase, place: Place, managedCategories: string[] = [], managedTags: string[] = []) {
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
    placeIds: parseStringArray(row.place_ids_json),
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
