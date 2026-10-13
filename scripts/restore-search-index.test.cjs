const assert = require('node:assert/strict');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { functions } = require('./test-support.cjs');

test('full restore rebuilds category/tag search used by shopping links', async () => {
  const labels = functions('src/services/placeLabels.ts', [
    'cleanPlaceTerm', 'isString', 'firstCleanTerm', 'getPlaceDisplayName',
    'getPlaceSearchTerms', 'getPlaceCategoryTerms', 'getPlaceTagTerms',
  ], {
    getCategorySearchTerms: value => [value],
    getCanonicalCategory: value => value,
    getFuzzySuggestions: () => [],
  });
  const placeApi = functions('src/services/placeDatabase.ts', [
    'PLACE_COLUMNS', 'uniqueClean', 'clampRating', 'preparePlaceForDatabase', 'writePlace',
  ], { ...labels, getPlacePhoneNumbers: () => [], sanitizeCountryCode: () => undefined });
  const { APP_DATA_SCHEMA_SQL } = functions('src/services/appDatabase.ts', ['APP_DATA_SCHEMA_SQL']);
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(APP_DATA_SCHEMA_SQL);
    sqlite.exec(`CREATE TABLE places (${placeApi.PLACE_COLUMNS.map(column => `${column} ${column === 'id' ? 'TEXT PRIMARY KEY' : 'TEXT'}`).join(',')});
      CREATE TABLE place_terms (place_id TEXT);
      CREATE TABLE place_photos (place_id TEXT, uri TEXT);`);
    const transaction = {
      runAsync: async (sql, params = []) => sqlite.prepare(sql).run(...params),
    };
    const db = { withExclusiveTransactionAsync: async task => {
      sqlite.exec('BEGIN');
      try { await task(transaction); sqlite.exec('COMMIT'); }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    } };
    const { restorePlacesTransaction } = functions('src/services/appDatabase.ts', ['restorePlacesTransaction'], {
      ensurePlaceDatabase: async () => {}, getAppDatabaseAsync: async () => db,
      ...placeApi, writePlaceTerms: async () => {},
      managedTermInitializedKey: type => `initialized-${type}`,
    });
    await restorePlacesTransaction({
      appJson: {}, managedCategories: [], managedTags: [], shopping: { lists: [], items: [] },
    }, [{
      id: 'restored', name: 'Unrelated business name', categories: ['Cafe'], keywords: ['قهوة'],
      location: { latitude: 30.0444, longitude: 31.2366 }, photos: [], menuPhotos: [],
      createdAt: '2026-10-12T00:00:00Z', updatedAt: '2026-10-12T00:00:00Z',
      // Photo conversion produces a portable place without derived search fields.
    }]);
    for (const term of ['cafe', 'قهوة']) {
      const matches = sqlite.prepare('SELECT id FROM places WHERE search_text LIKE ?').all(`%${term}%`);
      assert.equal(matches.length, 1, `restored category/tag must match ${term}`);
    }
    const restored = JSON.parse(sqlite.prepare('SELECT payload_json FROM places').get().payload_json);
    assert.ok(restored.searchTerms.includes('Cafe'));
    assert.ok(restored.searchTerms.includes('قهوة'));
  } finally { sqlite.close(); }
});
