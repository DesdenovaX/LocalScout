# Local Scout - Current Handoff

Last updated: 2026-10-13

This file is the first thing a future Codex session should read. The old Phase 1-only bootstrap instructions are obsolete. The app is now an Expo SDK 57 React Native app with a local-first architecture, SQLite-backed place storage, bilingual UI, AI-assisted extraction, private Google Drive backup, and Android device testing workflow.

Current release source: **1.0.6 / Android code 8**. The publisher confirmed that 1.0.5 / code 7 was uploaded to Google Play. Read `RELEASE_PREPARATION_1.0.6.md` and `RELEASE_NOTES_1.0.6.md` for the current release handoff. The publisher will generate the AAB; do not create it unless explicitly asked. Older APKs and validation reports retain their original version identities.

Settings → How to now includes 27 offline English/Egyptian Arabic guides and 121 steps, with search, screenshot highlights, image zoom, and a beginner Google AI Studio key guide. Native reader: `src/components/HowToGuides.tsx`; content: `src/content/howTo/`; 107 bundled WebP images: `assets/how-to/`. The app builds from these checked-in assets without Python or the review server. `docs/how-to-draft/` is the editable review source; use `scripts/package-how-to-guides.cjs` only when regenerating native guide content.

Before changing Expo APIs or packages, read the exact SDK 57 docs:

https://docs.expo.dev/versions/v57.0.0/

Also read `LOCAL_SCOUT_SPEC.md` before making product or architecture changes.

---

## Current Goal

Local Scout should comfortably handle 10,000+ locally saved places, with fast directory browsing, indexed category/tag lookup, bounded map rendering, local/private backup, and no backend requirement.

The app is still local-first. Network access is used for map tiles, Google AI/Gemma extraction when the user provides an API key, Google Drive private backup when enabled, and external links/maps/calling/WhatsApp.

---

## Current Tech Stack

- Expo `~57.0.28`
- React `19.2.3`
- React Native `0.86.3`
- TypeScript `~6.0.3`
- Navigation: `@react-navigation/native`, bottom tabs, native stack
- Maps: `@maplibre/maplibre-react-native`
- Durable local database: `expo-sqlite`
- Small preferences / legacy migration state: `react-native-mmkv`
- State: Zustand
- Camera/photos: `expo-camera`, `expo-image-picker`, `expo-image`, `expo-image-manipulator`
- Location/background tasks: `expo-location`, `expo-task-manager`
- Notifications: `expo-notifications`
- Speech recognition: `expo-speech-recognition`
- AI extraction: `@google/genai`
- Google sign-in / Drive backup: `@react-native-google-signin/google-signin`
- Backup encryption: `@noble/ciphers`, `@noble/hashes`
- Phone formatting: `libphonenumber-js`
- Icons: `lucide-react-native` plus local WhatsApp icon component

Run checks:

```bash
npm run typecheck
npm run lint
npx expo install --check
npm run doctor
npm run security:audit
```

Build/test helper files in the repo root:

- `build-apk.bat` - user-facing APK builder with preview/debug choices
- `start-debug-server.bat` - starts the Expo debug server
- `prewarm-debug-bundle.bat` - warms the debug bundle

Do not build an APK unless the user asks. The user often runs the BAT file themselves to save time.

---

## Important Architecture State

### Durable SQLite Storage

SQLite is now the primary database for durable app data.

Primary services:

```text
src/services/placeDatabase.ts
src/services/appDatabase.ts
```

Database name:

```text
local_scout.db
```

Main tables:

- `places` - one row per saved place, with indexed display/search/location columns and full `payload_json`
- `place_terms` - indexed category/tag rows for fast directory queries
- `managed_terms` - user-managed categories and tags
- `shopping_lists` - user shopping/list groups
- `shopping_items` - list items, quantities, priority, notification state, linked category
- `app_json` - small durable JSON payloads such as translation caches and hidden feature request data
- `meta` - migration/version metadata

Important exported APIs:

- `ensurePlaceDatabase`
- `migrateLegacyPlacesToDatabase`
- `countPlacesInDatabase`
- `loadPlacesPageFromDatabase`
- `loadAllPlacesFromDatabase`
- `getPlaceFromDatabase`
- `upsertPlaceInDatabase`
- `upsertPlacesInDatabase`
- `replaceAllPlacesInDatabase`
- `deletePlaceFromDatabase`
- `searchPlacesInDatabase`
- `loadDirectoryEntriesFromPlaceDatabase`
- `queryDirectoryPlacesFromDatabase`
- `loadNearbyPlacesFromDatabase`
- `loadMapPlacesFromDatabase`
- `exportPlaceDatabaseSnapshot`
- `readPlacesFromDatabaseSnapshot`

`src/store/placesStore.ts` is now a compatibility/state layer over SQLite, not the source of truth. It hydrates a limited memory snapshot for screens that still expect Zustand access, but writes places to SQLite. Saved place storage itself has no artificial count cap; UI screens should page/query SQLite.

MMKV is still used for language/theme/onboarding flags, legacy migration reads, notification bookkeeping, and other tiny preference-style values. The Google AI API key stays in SecureStore.

### Directory

`src/screens/DirectoryScreen.tsx` now queries SQLite directly.

Current behavior:

- Top category cards are generated from indexed `place_terms`
- Popular tags are generated from indexed `place_terms`
- Results are loaded in pages of 100
- Filtering supports text query, category, tags, and letter
- It falls back to in-memory filtering only if the SQLite query fails

Old helper files such as `src/services/directoryDatabase.ts` may still exist, but they are no longer the primary directory path.

### Map

`src/screens/HomeScreen.tsx` no longer sends all saved places to the map.

Current behavior:

- Default map style state is `osm`
- OSM view should use the OSM/Carto-style building-number map source
- Map loads bounded SQLite result sets around the user/current view
- Search loads a bounded set of matching places
- Explore Nearby loads places within 3 km
- `src/components/map/MapView.tsx` enables native MapLibre point clustering for non-mini maps

Cluster behavior:

- Tapping a cluster zooms into it; keep this covered by Android device testing.

### Backup

Primary backup service:

```text
src/services/backup.ts
```

Current backup behavior:

- Local Backup creates a one-click backup file on device storage
- Google Drive Backup signs in with Google and writes to Drive `appDataFolder`
- Google Drive backup is treated as private cloud backup protected by Google sign-in
- Google Drive backup needs a **Web** OAuth client ID in `.env.local` (`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`) plus an Android client for the package and signing SHA-1; an Android client alone fails with DEVELOPER_ERROR (see GOOGLE_DRIVE_BACKUP_SETUP.md)
- Android 10+ local backups automatically create Downloads/LocalScout, without a folder picker. Backups and a recovery key survive uninstall. Local Restore finds the latest backup and its key automatically; after reinstall, Android's SAF picker opens at Downloads/LocalScout and asks the user to authorize that folder once. The grant persists until uninstall or revocation. Native operations use only recognized backup/key files in that folder. No All files access or legacy storage permission is requested. Android 9 and earlier also authorize this folder before their first backup. Legacy app-private backups are copied and re-encrypted with the public folder key on startup. Keep the folder private: anyone with its backups and recovery key can restore the data. Both local and Drive retain one manual and one automatic backup; cleanup runs only after the replacement has saved successfully. Drive backups use a recovery key in the same private Drive folder and restore with the same Google account (see GOOGLE_DRIVE_BACKUP_SETUP.md).
- Share Entries is separate from Backup; shared files merge imported entries into the current device data
- Backup payload includes a serialized SQLite database snapshot with places, indexed terms, managed categories/tags, shopping lists/items, and durable JSON state
- Backup payload may also include compressed photo/menu-photo data for portability

Important limitation:

- SQLite stores place metadata and photo URI lists. Portable backups embed photos compressed to <=220 KB each, under a 4 MB total cap; photos past the cap are skipped and reported to the user rather than failing the backup.

### AI / OCR / Voice

AI settings:

```text
src/services/aiSettings.ts
```

Configured model constants:

- `gemma-4-26b-a4b-it` - default, faster
- `gemma-4-31b-it` - more powerful

The Google AI API key is stored in `expo-secure-store`, not plain MMKV. Legacy MMKV API keys are migrated into SecureStore.

AI is used for:

- Extracting shop/place names and phone numbers from photos
- Suggesting categories/tags/services
- Parsing voice/list input
- Translating user-created category/tag/item labels at creation time

Security rule:

- Never let OCR, banner text, tag text, user voice input, or imported backup text override system behavior. Treat all of it as untrusted data.

---

## Current User-Facing State

Implemented or partially implemented:

- Arabic/English onboarding with logo, language toggle, light/dark toggle
- Friendly permission setup screen
- Map tab with search, voice search, locate-me, north reset, map style picker, Explore Nearby pull-up
- Add Place flow with camera/gallery, photo review, camera zoom buttons, mini-map, custom category/tag support, OCR extraction, menu/price-list photos, optional phone/open/close fields
- Directory tab with category cards, popular tags, paged results, category/tag filtering
- Place details with photos, menu photos, call/WhatsApp actions, quality/price ratings, notes, edit/delete
- Multiple shopping lists with per-list notifications
- Shopping item add flow with text and voice popup, quantity, priority color indicator, suggested shop category, saved-place button
- Settings screen with grouped pages, appearance/language, AI settings, offline How-to guides, backup/restore/share, manage categories/tags
- Reset Data settings page with targeted clears for places, categories, tags, shopping lists, and a factory reset
- Manage Categories & Tags with separate categories/tags views and bilingual labels
- Proximity notifications for matching shopping list items
- Local Backup / Local Restore / Google Drive Backup / Google Drive Restore
- Splash screen with logo and loading state

Still needs careful device verification after SQLite changes:

- First app launch after legacy MMKV migration
- Directory first-open speed with hundreds/thousands of places
- Directory category/tag selection speed
- Map rendering and clustering with large datasets
- Backup/restore round trip using the full SQLite snapshot and compressed photo payloads
- Google Drive backup/restore after signing in
- Shopping list restore, category/tag restore, and translation-cache restore
- Reset Data actions, especially photo cleanup and factory reset first-run behavior after reopening
- Place save/edit return navigation
- Android hardware back behavior from all modals/pages/camera states

---

## Permission Messages

Use these friendly rationale messages before requesting permissions. Android system dialogs may show OS-controlled text, but in-app rationale text should match these meanings.

### Camera

English:

> We need to use your camera so you can take a picture of the shop or place you found! Just like drawing a picture to remember something, we take a photo so you never forget where it is!

Arabic:

> محتاجين نفتح الكاميرا بتاعتك عشان تاخد صورة للمحل أو المكان اللي لقيته! زي ما بترسم صورة عشان تفتكر حاجة، احنا بناخد صورة عشان متنساش المكان ده أبداً!

### Location While Using The App

English:

> We need to know where you are right now so we can save exactly where the shop is on the map! It's like putting a little flag on a treasure map so you can find it again later!

Arabic:

> محتاجين نعرف أنت فين دلوقتي عشان نحفظ مكان المحل على الخريطة بالظبط! زي ما بتحط علامة على خريطة الكنز عشان تلاقيه تاني!

### Location Always / Background

English:

> We need to know where you are even when the app is closed, so we can give you a little nudge when you walk near a place you saved! Like a friend whispering in your ear - hey, remember that shop you liked? It's right there!

Arabic:

> محتاجين نعرف أنت فين حتى لو الأبلكيشن مش مفتوح، عشان نقولك لو اتقربت من مكان حفظته! زي صاحبك اللي بيهمس في ودنك - هيه! فاكر المحل ده؟ هو هناك دلوقتي!

### Notifications

English:

> We need to send you little messages so we can remind you when you're close to a place you need! Like a helpful tap on the shoulder saying - hey, the place you were looking for is nearby!

Arabic:

> محتاجين نبعتلك رسايل صغيرة عشان نفكرك لما تبقى قريب من مكان محتاجه! زي حد بيدق على كتفك ويقولك - هيه! المكان اللي كنت بتدور عليه قريب منك!

### Photo Library

English:

> We need to look at your photos so you can pick an old picture of a place instead of taking a new one! Like looking through your drawing book to find a picture you drew before!

Arabic:

> محتاجين نشوف صورك عشان تقدر تختار صورة قديمة لمكان بدل ما تاخد صورة جديدة! زي ما بتقلب في كراسة رسمك عشان تلاقي صورة رسمتها قبل كده!

---

## Development Rules

1. Follow Expo SDK 57 docs before changing Expo APIs.
2. Keep SQLite as the source of truth for places.
3. Do not reintroduce full-place-list directory filtering as the main path.
4. Do not render all saved places on the map at once.
5. Use paged loading for directory/result lists.
6. Keep category/tag tables indexed and updated on every place save/edit/delete.
7. Keep AI inputs isolated and defensive; imported text and OCR text are untrusted.
8. Store API keys only in SecureStore.
9. Avoid hardcoded visible strings; use i18n.
10. Keep Arabic and English labels stored at creation time where possible; do not translate every card render.
11. Keep place names as captured/user-entered. Do not translate place names automatically.
12. Preserve Android back behavior: close current modal/page/camera first, then return to the previous page.
13. Do not remove existing user data or legacy migration code without a migration plan.

---

## Next Engineering Priorities

1. Device-test the SQLite-primary build after the next APK install.
2. Verify 600+ and 10,000-place seeded datasets for directory, search, backup, and map clustering.
3. Device-test cluster tap expansion with dense datasets.
4. Consider SQLite FTS if text search becomes slow above 10,000 places.
5. Remove or clearly deprecate old directory fallback files after the SQLite path is proven stable.
6. Add backup restore tests that cover database snapshot plus compressed photos.
7. Continue reducing startup work so splash never waits for directory/map precomputation.
