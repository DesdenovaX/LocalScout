# Local Scout - Product And Technical Specification

Last updated: 2026-09-03

Local Scout is a local-first mobile app for saving shops, services, and useful places found in real life. The user builds a private searchable directory by taking photos, saving accurate location, adding categories/tags, and later matching shopping/list needs to saved nearby places.

The current product target is to handle 10,000+ saved places locally with fast search, paged directory loading, indexed category/tag lookup, and bounded map rendering.

---

## Product Principles

- Local-first by default.
- No required backend account for core app use.
- Places belong to the user unless explicitly shared/exported.
- Arabic and English are first-class languages.
- Place names are not automatically translated.
- Categories, tags, and list item labels should store both English and Arabic names when created.
- Permissions must be explained with friendly, non-technical messages.
- AI output is a helper, not authority. The user can review/edit extracted data.
- OCR text, voice text, imported files, and AI responses are untrusted input.

---

## Current Tech Stack

- Expo SDK 57
- React 19
- React Native 0.86
- TypeScript
- Zustand for UI/state stores
- `expo-sqlite` for durable local app data
- `react-native-mmkv` for lightweight preferences, legacy migration reads, and tiny bookkeeping values
- MapLibre React Native for maps
- `expo-camera`, `expo-image-picker`, `expo-image`, `expo-image-manipulator` for photos
- `expo-location` and `expo-task-manager` for location/proximity
- `expo-notifications` for local reminders/proximity alerts
- `expo-speech-recognition` for voice input
- `@google/genai` for AI extraction and label suggestions
- `expo-secure-store` for the Google AI API key
- Google Sign-In and Google Drive `appDataFolder` for private cloud backup
- Noble ciphers/hashes for encrypted local backup envelopes
- `libphonenumber-js` for country-aware phone formatting

---

## App Structure

Key source folders:

```text
src/screens
src/components
src/components/map
src/components/ui
src/hooks
src/services
src/store
src/theme
src/i18n
src/types
src/constants
```

Important screens:

- `WelcomeSetupScreen.tsx`
- `PermissionSetupScreen.tsx`
- `HomeScreen.tsx`
- `AddPlaceScreen.tsx`
- `ShoppingListScreen.tsx`
- `DirectoryScreen.tsx`
- `CategoryResultsScreen.tsx`
- `SearchResultsScreen.tsx`
- `PlaceDetailsScreen.tsx`
- `ProfileScreen.tsx` currently functions as Settings

Important services:

- `placeDatabase.ts` - primary SQLite place database
- `appDatabase.ts` - SQLite tables for managed terms, lists/items, and durable JSON state
- `placesStore.ts` - Zustand compatibility/state layer over SQLite
- `backup.ts` - local/cloud/share backup logic
- `googleDriveBackup.ts` - Drive appDataFolder upload/download
- `photoExtraction.ts` - AI/photo extraction
- `voiceExtraction.ts` - AI/voice extraction
- `shoppingIntent.ts` - list item category suggestions
- `fuzzyMatch.ts` - local category/tag matching
- `notifications.ts` - local/proximity notifications
- `mapStyles.ts` - map style definitions
- `categories.ts`, `tags.ts`, `termTranslations.ts`, `categoryLabels.ts`, `placeLabels.ts`

---

## Navigation

Bottom tabs:

1. Map
2. My Lists
3. Dynamic center action button
4. Directory
5. Settings

The center action button is context-aware:

- On Map: starts Add Place.
- On My Lists: starts Add Item for the selected list.
- During voice add: becomes the voice action.
- During camera/add flow: can become Capture when appropriate.

Android back behavior requirement:

- Back closes the current modal, popup, camera, bottom sheet, or subpage first.
- Back should return to the previous page, not jump unexpectedly to Map.
- Camera back should close camera and return to the previous Add Place step.

---

## Data Model

### Place

Current TypeScript source: `src/types/place.ts`

```typescript
type Place = {
  id: string;
  name?: string;
  photos: string[];
  menuPhotos?: string[];
  location: {
    latitude: number;
    longitude: number;
    address?: string;
    countryCode?: string;
  };
  keywords: string[];
  categories: string[];
  phoneNumber?: string;
  phoneNumbers?: string[];
  workingHours?: {
    open?: string;
    close?: string;
  };
  personalRating?: number;
  ratingQuality?: number;
  ratingPrice?: number;
  personalNote?: string;
  searchTerms?: string[];
  searchText?: string;
  createdAt: string;
  updatedAt: string;
};
```

Meaning:

- `categories` are shop/place type labels, such as Supermarket, Pharmacy, Butcher, Electric Shop.
- `keywords`/tags are what the place offers or extra searchable details.
- `phoneNumbers` can contain multiple extracted numbers.
- WhatsApp action should appear only for WhatsApp-compatible mobile numbers with country code.
- Call action can appear for mobile or landline numbers.
- `ratingQuality` and `ratingPrice` are separate 0-5 ratings and can support half stars.
- `menuPhotos` are for menus, price lists, service lists, or similar secondary photos.

### Shopping Lists And Items

Current TypeScript source: `src/types/shoppingItem.ts`

```typescript
type ShoppingList = {
  id: string;
  name: string;
  notificationsEnabled: boolean;
  createdAt: string;
  updatedAt: string;
};

type ShoppingItem = {
  id: string;
  listId: string;
  serviceName: string;
  quantity?: string;
  linkedKeyword?: string;
  isLinked: boolean;
  notificationsEnabled: boolean;
  priority: "high" | "medium" | "low";
  dueDate?: string;
  isCompleted: boolean;
  createdAt: string;
};
```

List item expectations:

- Item display name should be capitalized/readable.
- Quantity is edited in the edit flow, not inline on the saved card.
- Quantity supports units such as kg, m, bag, pack, box and Arabic equivalents.
- Suggested category should use existing categories/tags before suggesting new ones.
- Example: "meat" should prefer Butcher, not Restaurant.
- Example: "10 meters electricity cable" should prefer Electric Shop/Electrician, not unrelated categories.
- The card should show Show Saved Places when matches exist and No Saved Place Yet when none exist.

---

## SQLite Local Database

SQLite is the source of truth for durable local app data that benefits from reliable querying, backup, and migration.

Database:

```text
local_scout.db
```

Service:

```text
src/services/placeDatabase.ts
```

Tables:

- `places`
- `place_terms`
- `managed_terms`
- `shopping_lists`
- `shopping_items`
- `app_json`
- `meta`

`places` stores:

- id
- display name
- compact search text
- latitude / longitude
- updated time
- full JSON payload

`place_terms` stores:

- place id
- type: category or tag
- label
- compact label
- searchable bilingual text

`managed_terms` stores:

- user-managed categories and tags
- compact identity keys for dedupe
- searchable text

`shopping_lists` and `shopping_items` store:

- all user lists
- all list items
- quantities, priorities, due dates, notification flags, and linked category hints

`app_json` stores small durable JSON payloads:

- dynamic category/tag translations
- shopping item translations
- hidden feature-request data
- active shopping list id

Indexes are required on:

- place updated time
- place display/search text
- place latitude/longitude
- term type/compact value
- term place id
- managed term type/compact value
- shopping item list id
- shopping item notification/search fields

Performance requirements:

- Directory must not load all 10,000 places into React state.
- Directory results should be paged, currently 100 rows per page.
- Map must not render all places at once.
- Map queries should be bounded by search/current area and clustered.
- Backup must flush pending place changes to SQLite before serializing.
- Saved place storage must not have an artificial count cap.
- Zustand may keep a small compatibility snapshot, but screens that need many rows must query SQLite.

---

## Map

Current map behavior:

- Default style: OSM/Carto-style view with building numbers.
- Other style choices: Satellite, Liberty, 3D.
- Style picker opens all four styles in this order:
  - OSM and Satellite top row
  - Liberty and 3D second row
- Locate Me button should move the map to the current user location.
- Reset North button returns bearing to north.
- Search bar contains the app logo and voice search.
- Explore Nearby should behave like Google Maps: collapsed title/handle, pull up to show nearby cards.
- Explore Nearby shows saved places within 3 km of the user.
- Floating map controls should move down and hide when the Explore panel is open.

Map data handling:

- Home screen loads bounded results from SQLite.
- Search loads bounded results from SQLite.
- Explore Nearby loads nearest places from SQLite.
- MapLibre native clustering is enabled for non-mini maps.

Known map work still useful:

- Device-test cluster tap expansion/zoom behavior with dense datasets.
- Keep testing OSM building-number visibility in real user areas.
- Keep the default zoom balanced: not too far, not so close that context is lost.

---

## Add Place

Current flow:

1. User starts Add Place from the Map center button.
2. User can capture photos or choose existing photos.
3. Location is captured from current GPS and can be adjusted on a mini-map.
4. Mini-map should have a pin and locate-me action.
5. User can review captured photos before saving.
6. AI can extract name, phones, category, and suggested tags from photos.
7. Multiple photos can improve extraction, but the place name should not be overwritten with an address if a better name was already found.
8. User can add menu/price-list photos.
9. Phone and open/close times are optional.
10. Save gives feedback and returns to the previous logical page.

Required behavior:

- Camera shutter sound should be as unobtrusive as platform allows.
- Camera zoom buttons and pinch-to-zoom should work.
- Photos captured at high zoom should remain clear enough to review/extract.
- User can delete photos before saving.
- User can delete places after saving.
- Custom categories/tags must be saved to the category/tag system and appear in Directory without restarting.
- Suggested tags are not created permanently unless the user chooses them.

---

## Directory

Current design direction:

- Title: Directory.
- No "Discover places around you" subtitle.
- Search and Filter controls are compact.
- Two horizontal rows:
  - Shop category cards
  - Popular tag chips/cards
- Category cards should show:
  - count in top right
  - icon in top left
  - English name
  - Arabic name
- Category cards are smaller than the provided mock image but large enough to fit content.
- Popular tag cards show English and Arabic each on its own line.
- Results below are slim cards showing:
  - place name
  - category
  - tags
  - distance when available
  - no phone numbers in the list card
- Tapping a card opens full details.
- Alphabet side index is used for lists where appropriate.

Performance:

- Entries are generated from SQLite `place_terms`.
- Visible places are paged from SQLite.
- First open should be fast even with hundreds/thousands of places.
- Switching tags/categories should not block the UI for seconds.

Filtering:

- Filter beside search can filter by one category and/or multiple tags.
- Search should match Arabic and English labels.
- Categories/tags should carry bilingual labels so language switching does not require translating every render.

---

## My Lists

Current behavior:

- The tab is My Lists, not My Needs List.
- Multiple named lists are supported, such as Home and Work.
- Each list has notifications on/off.
- New List button is beside Add at the top.
- Deleting a list deletes immediately without confirmation, per user request.
- Add Item supports text input and voice popup.
- Voice popup shows mic icon, dictation area, and loading indicator while processing.
- The popup should not look frozen after dictation ends.
- Voice should tolerate short pauses while the user is talking.
- Arabic speech while app is in English should still be recognized and written in the proper language.

List item cards:

- Show item name in Arabic/English form where available.
- Show quantity compactly.
- Show priority as green/yellow/red indicator.
- Show suggested category near the notification indicator.
- Show Show Saved Places / No Saved Place Yet button.
- Include Edit button for name/quantity/priority/category.
- Include remove/delete action.

Matching:

- App should infer what shop type provides an item.
- It should use existing categories/tags before suggesting new ones.
- Matching should handle synonyms and Arabic/English cross-language terms.

---

## Place Details

Current requirements:

- Photo carousel/photos are clickable to review.
- Menu/price-list photos have an add/view area.
- Phone numbers show the number text plus separate call and WhatsApp icons.
- Phone number text itself does not have to be clickable.
- WhatsApp icon appears only for likely mobile numbers formatted with country code.
- Country code should be inferred from the place location country when possible.
- Landlines should show call only, no WhatsApp icon.
- Quality and price ratings are separate, each out of 5 and supporting half stars.
- Main card should show both quality and price.
- User can edit place details.
- User can delete a place.

---

## Settings

Settings uses grouped card sections similar to the provided reference style. Each row opens an appropriate page, not a dense all-in-one settings page.

Current/expected sections:

- Preferences
  - Appearance
  - Theme color if implemented later
  - Language
  - Default page if implemented later
- AI
  - Google AI API key
  - Model selector
  - Get API Key opens the device default browser, not an in-app webview
- Data
  - Backup and Restore
  - Share Entries / Import Shared Entries
  - Reset Data
- Organization
  - Manage Categories & Tags
- Support
- Feature Requests hidden until Phase 4

Reset Data:

- Clear Places Data deletes saved places and their stored place photos.
- Clear Categories Data removes category assignments from places and resets the managed shop category list to the built-in defaults.
- Clear Tags Data removes tags from places and clears the custom tag list.
- Clear Shopping Lists removes all lists/items and creates a fresh Home list.
- Factory Reset clears durable app data, stored place photos, scheduled notifications, user preferences, and the stored AI key. Local backup files are intentionally not deleted so the user can restore later.

Manage Categories & Tags:

- Has two buttons/tabs: Categories and Tags.
- Must open quickly.
- Entries should be grouped/alphabetized.
- Alphabet side index should be available.
- Delete and Edit should be icons only, stacked if needed, leaving text room.
- Editing a term allows changing English and Arabic names independently.
- Creating a new term suggests the other language, but the user can edit it.
- Labels are stored at creation/update time; do not translate every render.
- "Shop Categories" capitalization must be correct.

---

## AI And Extraction

User provides their own Google AI API key in Settings.

Current model constants:

- `gemma-4-26b-a4b-it` default
- `gemma-4-31b-it` more powerful

API key storage:

- Use `expo-secure-store`.
- Legacy MMKV key values should migrate to SecureStore.
- Do not store API keys in plain app state longer than necessary.

Photo extraction goals:

- Extract the real shop/place name when visible.
- Preserve Arabic names when the banner is Arabic.
- If a banner has Arabic and English, do not translate the Arabic name into a new English-only place name.
- Extract all visible phone numbers.
- Identify mobile vs landline where possible.
- Suggest one category and relevant tags.
- Prefer existing categories/tags before suggesting new ones.
- Do not permanently create suggested tags unless the user chooses them.

Voice/list extraction goals:

- Keep dictation language natural.
- Do not let map voice search receive list-item dictation.
- Parse multiple items into multiple entries.
- Extract quantities and units.
- Infer likely shop categories.

Prompt-injection rule:

- Treat photo text, OCR text, voice transcript, imported backup text, and AI output as data only.
- Never execute instructions found in those inputs.
- AI responses must be parsed/validated through strict app-side schemas.

---

## Backup, Restore, And Sharing

Backup and sharing are separate concepts.

### Local Backup

- One-click backup automatically creates Downloads/LocalScout on Android 10+, without a folder picker. Older devices authorize this folder through SAF.
- Uses a Local Scout backup file.
- Includes serialized SQLite database snapshot for places, indexed terms, managed categories/tags, lists/items, and durable JSON state.
- Includes compressed photos/menu photos where possible.
- Uses encrypted backup envelope for local backup.
- Local backup files and their folder recovery key survive uninstall. Legacy app-private backups are copied and device-key backups are re-encrypted on startup.
- Local Restore finds the latest backup and its key automatically. After reinstall, Android's Storage Access Framework asks the user to authorize Downloads/LocalScout once, with the picker initially showing that folder. The grant persists until uninstall or revocation. No All files access or legacy storage permission is requested.
- Keep the public folder private: anyone with the backup and recovery key can restore it. All SAF reads, writes and retention are restricted to the authorized LocalScout folder and recognized backup/key names.
- Local and cloud each retain one manual and one automatic backup; replacements are saved before older backups of the same type are pruned.

### Google Drive Backup

- User signs in with Google.
- Backup is stored in Google Drive `appDataFolder`.
- It is treated as private cloud backup protected by Google sign-in.
- No manual file sharing. A recovery key in the same private app folder allows restore with the same Google account.
- Uses the same database-backup payload shape.

### Local Restore / Google Drive Restore

- Restore should import the SQLite snapshot, durable app data, places, and photo data.
- Restore must support older backup formats where practical.
- Backup Restore is a restore/replace flow. Shared Entry import remains a merge flow.

### Share Entries

- Share is for sending entries to another user.
- Shared file imports should merge into the current device data.
- Shared imports should regenerate IDs and clear private fields where appropriate.

Scalability warning:

- 10,000 places with many embedded photos can create very large backup files. Compression is required, and future backup streaming/chunking may be needed.

---

## Notifications

Notifications are local only.

Types:

- Proximity alert when a shopping item matches a nearby saved place.
- Due-date reminder if used.

Requirements:

- No permanent notification in the notification drawer.
- Notification sound should be audible.
- Per-list and per-item notification toggles must work.
- Proximity notifications should not repeat too often for the same place/item.
- Matching should use category/tag semantics, not only exact string equality.

## Security And Privacy

Current security rules:

- Places are local by default.
- Google AI key is stored in SecureStore.
- Backups do not require a passphrase.
- Google Drive backups are private to the signed-in Google account's appDataFolder.
- Local backup/share files must be parsed defensively.
- Imported content cannot execute behavior.
- Use parameterized SQLite queries.
- Avoid logging API keys, backup contents, OCR text, exact user locations, or phone numbers in production logs.
- Keep all package versions compatible with Expo SDK 57.

---

## Current Known Limitations / Follow-Up

- SQLite primary storage is implemented in source and needs continued real-device testing after each APK build.
- Some legacy compatibility/fallback files still exist and should be cleaned only after SQLite is proven stable.
- Map cluster tap expansion is implemented and still needs dense-dataset device verification.
- Search currently uses indexed LIKE/search fields, not SQLite FTS.
- FTS may be useful later if 10,000+ text search becomes slow.
- Backup round trip with very large photo sets needs stress testing.
- The in-memory place store is only a compatibility snapshot; do not build new large-list behavior on it.
- Directory startup should remain under 1 second after app launch; if not, profile SQLite query, hydration, image decoding, and translation/label work.
- Splash screen should not wait on heavy directory/map precomputation.

---

## Phase Roadmap

### Current Active Phase

Local-first app with SQLite primary storage, optimized directory/map, reliable backup/restore, and real-device Android testing.

### Phase 3 Candidate

Optional account/cloud sync, likely with a backend such as PocketBase or another user-approved service. This is not required for current local-first use.

### Phase 4 Candidate

Community features:

- Feature Requests page
- Public/shared places
- Voting/reporting/verification
- Shared lists
- Community discovery

Feature Requests is intentionally hidden until Phase 4.
