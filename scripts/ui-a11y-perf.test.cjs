const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const placeDetailsSource = read("src/screens/PlaceDetailsScreen.tsx");
const profileScreenSource = read("src/screens/ProfileScreen.tsx");
const ratingStarsSource = read("src/components/ui/RatingStars.tsx");
const categoryResultsSource = read("src/screens/CategoryResultsScreen.tsx");
const directorySource = read("src/screens/DirectoryScreen.tsx");
const placeCardSource = read("src/components/ui/PlaceCard.tsx");
const homeScreenSource = read("src/screens/HomeScreen.tsx");
const shoppingListSource = read("src/screens/ShoppingListScreen.tsx");
const placePinSource = read("src/components/map/PlacePin.tsx");
const mapviewSource = read("src/components/map/MapView.tsx");
const english = JSON.parse(read("src/i18n/translations/en.json"));
const arabic = JSON.parse(read("src/i18n/translations/ar.json"));

// 1. Localized back labels for the two hardcoded "Back" buttons.
test("back buttons expose a localized label instead of the hardcoded string Back", () => {
  assert.equal(english["common.back"], "Back");
  assert.equal(arabic["common.back"], "رجوع");

  assert.doesNotMatch(placeDetailsSource, /accessibilityLabel="Back"/);
  assert.match(placeDetailsSource, /accessibilityLabel=\{t\("common\.back"\)\}/);

  assert.doesNotMatch(profileScreenSource, /accessibilityLabel="Back"/);
  assert.match(profileScreenSource, /accessibilityLabel=\{t\("common\.back"\)\}/);
});

// 2. CategoryResults back button must not announce itself as Cancel.
test("CategoryResults back button uses the localized back label instead of common.cancel", () => {
  assert.doesNotMatch(categoryResultsSource, /accessibilityLabel=\{t\("common\.cancel"\)\}/);
  assert.match(categoryResultsSource, /accessibilityLabel=\{t\("common\.back"\)\}/);
});

// 3. Adjustable rating rows must say what they control and what the current value is.
test("RatingStars accepts an accessibility label and exposes the current value on the adjustable row", () => {
  assert.match(ratingStarsSource, /type RatingStarsProps = \{[\s\S]*?accessibilityLabel\?: string;/);
  assert.match(ratingStarsSource, /accessibilityLabel=\{accessibilityLabel\}/);
  assert.match(ratingStarsSource, /accessibilityValue=\{\{\s*now:\s*ratingValue, min: 0, max: 5 \}\}/);
  assert.match(ratingStarsSource, /min:\s*0,\s*max:\s*5/);
});

test("PlaceDetails rating stars announce which rating they control", () => {
  assert.match(placeDetailsSource, /<RatingStars[\s\S]*?accessibilityLabel=\{t\("details\.ratingQuality"\)\}/);
  assert.match(placeDetailsSource, /<RatingStars[\s\S]*?accessibilityLabel=\{t\("details\.ratingPrice"\)\}/);
});

// 4. PlaceCard must announce its name and its photo preview button.
test("PlaceCard announces its title as a button and labels the photo preview action", () => {
  assert.equal(english["details.viewPhoto"], "View photo");
  assert.equal(arabic["details.viewPhoto"], "عرض الصورة");

  const cardPressable = placeCardSource.slice(
    placeCardSource.indexOf("export const PlaceCard"),
    placeCardSource.indexOf("{place.photos[0] ? (")
  );
  assert.match(cardPressable, /accessibilityRole="button"/);
  assert.match(cardPressable, /accessibilityLabel=\{title\}/);
  assert.match(placeCardSource, /accessibilityLabel=\{t\("details\.viewPhoto"\)\}/);
});

// 5. Directory premium place cards must announce the place name.
test("DirectoryScreen premium place cards announce the place name for screen readers", () => {
  const cardStart = directorySource.indexOf("function PremiumDirectoryPlaceCard");
  assert.ok(cardStart >= 0, "PremiumDirectoryPlaceCard must exist");
  const cardEnd = directorySource.indexOf("function FilterGroup", cardStart);
  const card = directorySource.slice(cardStart, cardEnd);
  assert.match(card, /accessibilityRole="button"/);
  assert.match(card, /accessibilityLabel=\{title\}/);
});

// 6. Directory selection controls must expose their selected state.
test("Directory category cards, tag chips, and alphabet letters expose their selected state", () => {
  const allCategoryCard = directorySource.slice(
    directorySource.indexOf("function AllCategoryCard"),
    directorySource.indexOf("function DirectoryCategoryCard")
  );
  const categoryCard = directorySource.slice(
    directorySource.indexOf("function DirectoryCategoryCard"),
    directorySource.indexOf("function DirectoryTagChip")
  );
  const tagChip = directorySource.slice(
    directorySource.indexOf("function DirectoryTagChip"),
    directorySource.indexOf("function PremiumDirectoryPlaceCard")
  );
  assert.match(allCategoryCard, /accessibilityState=\{\{ selected \}\}/);
  assert.match(categoryCard, /accessibilityState=\{\{ selected \}\}/);
  assert.match(tagChip, /accessibilityState=\{\{ selected \}\}/);

  const alphabetSection = directorySource.slice(
    directorySource.indexOf("alphabet.map((letter)"),
    directorySource.indexOf("</ScrollView>", directorySource.indexOf("alphabet.map((letter)"))
  );
  assert.match(alphabetSection, /accessibilityState=\{\{ selected \}\}/);
});

// 7. Map style preview cards must expose their selected state.
test("HomeScreen map style previews expose their selected state", () => {
  const cardStart = homeScreenSource.indexOf("function StylePreviewCard");
  assert.ok(cardStart >= 0, "StylePreviewCard must exist");
  const card = homeScreenSource.slice(cardStart, homeScreenSource.indexOf("function ExplorePlaceCard", cardStart));
  assert.match(card, /accessibilityState=\{\{ selected \}\}/);
});

// 8. Shopping items must render through a virtualized list, not one full ScrollView.
test("ShoppingListScreen renders list items through a virtualized FlatList", () => {
  assert.match(shoppingListSource, /<FlatList/);
  assert.match(shoppingListSource, /data=\{activeItems\}/);
  assert.doesNotMatch(shoppingListSource, /activeItems\.map\(\(item\) =>/);
});

// 9. Directory place cards must be memoized so typing in search does not re-render every row.
test("PremiumDirectoryPlaceCard is memoized", () => {
  assert.match(directorySource, /const PremiumDirectoryPlaceCard = memo\(/);
});

// 10. Map pins must be focusable and carry the place name.
test("PlacePin accepts an accessibility label and MapView passes the place name to pins", () => {
  assert.match(placePinSource, /accessibilityLabel\?: string;/);
  assert.match(placePinSource, /accessibilityLabel=\{accessibilityLabel\}/);

  const markerLoop = mapviewSource.slice(mapviewSource.indexOf("markerFeatures.map((feature)"));
  assert.match(markerLoop, /<PlacePin[\s\S]*?accessibilityLabel=\{/);
});

// Guard: every translation key introduced by these fixes exists in both languages.
test("translation keys used by the fixes exist in both languages", () => {
  for (const key of ["common.back", "details.viewPhoto", "details.ratingQuality", "details.ratingPrice"]) {
    assert.ok(english[key], `missing en key ${key}`);
    assert.ok(arabic[key], `missing ar key ${key}`);
  }
});
