const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { cwd } = require("node:process");
const test = require("node:test");
const { stripTypeScriptTypes } = require("node:module");

const root = cwd();
const source = fs.readFileSync(path.join(root, "src/screens/AddPlaceScreen.tsx"), "utf8");
const buttonSource = fs.readFileSync(path.join(root, "src/components/ui/Button.tsx"), "utf8");
const photoExtractionSource = fs.readFileSync(path.join(root, "src/services/photoExtraction.ts"), "utf8");
const english = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/translations/en.json"), "utf8"));
const arabic = JSON.parse(fs.readFileSync(path.join(root, "src/i18n/translations/ar.json"), "utf8"));

const photoCardStart = source.indexOf('{t("add.addPhoto")}');
const categorySectionStart = source.indexOf('{t("categories.title")}', photoCardStart);
const photoCard = source.slice(photoCardStart, categorySectionStart);

test("keeps the final Add Place controls above the floating dock without a large dead band", () => {
  assert.doesNotMatch(source, /style=\{styles\.formScroll\}/);
  assert.match(source, /form:\s*\{\s*paddingBottom:\s*BOTTOM_TAB_HEIGHT\s*\+\s*BOTTOM_DOCK_BOTTOM_GAP\s*\+\s*8/);
});

test("uses one compact header row without the duplicate Add eyebrow", () => {
  assert.doesNotMatch(source, /styles\.headerEyebrow/);
  assert.match(source, /styles\.headerTools/);
  assert.match(source, /"Pin, photos, details\."/);
  assert.match(source, /"موقع، صور، تفاصيل\."/);
});

test("does not mark the whole Place and location section complete for a pin alone", () => {
  const sectionStart = source.indexOf('{t("add.placeAndLocation")}');
  const sectionEnd = source.indexOf("<InputField", sectionStart);
  assert.ok(sectionStart >= 0 && sectionEnd > sectionStart);
  assert.doesNotMatch(source.slice(sectionStart, sectionEnd), /<Check\b/);
});

test("titles the photo card Photo with Place and Menu target buttons", () => {
  assert.equal(english["add.addPhoto"], "Photo");
  assert.equal(arabic["add.addPhoto"], "الصورة");
  assert.equal(english["add.photoTargetPlace"], "Place");
  assert.equal(arabic["add.photoTargetPlace"], "المكان");
  assert.equal(english["add.photoTargetMenu"], "Menu");
  assert.equal(arabic["add.photoTargetMenu"], "المنيو");
  assert.match(source, /add\.photoTargetPlace/);
  assert.match(source, /add\.photoTargetMenu/);
  assert.equal(english["add.photoLimit"], "Up to 5 for Place and 5 for Menu.");
  assert.equal(arabic["add.photoLimit"], "حتى ٥ للمكان و٥ للمنيو.");
});

test("collapses empty category chip groups instead of reserving blank rows", () => {
  const categoryCard = source.slice(categorySectionStart, source.indexOf('{t("add.contactHours")}', categorySectionStart));
  assert.match(categoryCard, /suggestions\.length \|\| keywordInput\.trim\(\) \?/);
  assert.match(categoryCard, /categories\.length \|\| keywords\.length \?/);
  assert.match(categoryCard, /gap:\s*spacing\.sm/);
});

test("opens a capture-or-gallery popup for the chosen photo target", () => {
  assert.match(source, /photoSourceTarget/);
  assert.match(source, /setPhotoSourceTarget/);
  const popupStart = source.indexOf("styles.photoSourceSheet", source.indexOf("<Modal visible={Boolean(photoSourceTarget)}"));
  const popupEnd = source.indexOf("</Modal>", popupStart);
  assert.ok(popupStart >= 0 && popupEnd > popupStart);
  const popup = source.slice(popupStart, popupEnd);
  assert.match(popup, /add\.capture\b/);
  assert.match(popup, /add\.gallery\b/);
  assert.match(popup, /startCamera\(target\)/);
  assert.match(popup, /pickFromGallery\(\)/);
  assert.match(popup, /openPhotoReview\(uri, target\)/);
});

test("puts target buttons first and only renders a target row after that target has photos", () => {
  const actionsStart = photoCard.indexOf("styles.photoTargetActions");
  const placeRowStart = photoCard.indexOf("photos.length > 0 ?", actionsStart);
  const menuRowStart = photoCard.indexOf("menuPhotos.length > 0 ?", placeRowStart);

  assert.ok(actionsStart >= 0, "photo target actions must exist");
  assert.ok(placeRowStart > actionsStart, "Place row must follow the buttons");
  assert.ok(menuRowStart > placeRowStart, "Menu row must follow the Place row");
  assert.match(photoCard, /photos\.map\(/);
  assert.match(photoCard, /menuPhotos\.map\(/);
  assert.match(photoCard, /styles\.photoRow/);
  assert.match(photoCard, /add\.photoTargetPlace/);
  assert.match(photoCard, /add\.photoTargetMenu/);
  assert.match(photoCard, /setPreviewPhotoUri\(/);
  assert.doesNotMatch(photoCard, /title=\{t\("add\.captureMenu"\)\}/);
  assert.doesNotMatch(photoCard, /title=\{t\("add\.takePhoto"\)\}/);
  assert.doesNotMatch(photoCard, /title=\{t\("add\.chooseGallery"\)\}/);
  assert.doesNotMatch(photoCard, /add\.noPhoto/);
  assert.match(photoCard, /title=\{t\("add\.photoTargetMenu"\)\}[\s\S]*?variant="quiet"/);
});

test("keeps Menu thumbnails exactly the same size as Place thumbnails", () => {
  const readSize = (styleName) => {
    const match = source.match(new RegExp(`${styleName}:\\s*\\{[\\s\\S]*?width:\\s*(\\d+),[\\s\\S]*?height:\\s*(\\d+),`));
    assert.ok(match, `${styleName} size must exist`);
    return { width: Number(match[1]), height: Number(match[2]) };
  };

  assert.deepEqual(readSize("menuPhoto"), readSize("photo"));
  assert.deepEqual(readSize("menuPhotoWrapper"), readSize("photoWrapper"));
});

test("removes the separate Menu or price list card", () => {
  assert.doesNotMatch(source, /styles\.menuSection/);
  assert.doesNotMatch(source, /add\.menuPriceListHint/);
  assert.doesNotMatch(source, /setMenuSectionOpen/);
});

test("keeps the photo review preview before saving", () => {
  assert.match(source, /previewPhotoUri/);
  assert.match(source, /photoReview/);
  assert.match(source, /cropMode/);
});

test("drives the crop box on the UI thread without per-frame setState", () => {
  assert.doesNotMatch(source, /PanResponder\.create/);
  assert.doesNotMatch(source, /runOnJS\(updateCropSelection\)/);
  assert.match(source, /useSharedValue/);
  assert.match(source, /useAnimatedStyle/);
  assert.match(source, /runOnJS\(commitCropSelection\)/);
  assert.match(source, /Animated\.View/);
  assert.match(source, /GestureHandlerRootView/);
  assert.match(source, /Gesture\.Pan\(\)/);
});

test("keeps the center dock camera focused on place photos", () => {
  const centerStart = source.indexOf("centerActionRef.current = () =>");
  const centerEnd = source.indexOf("const removePhoto", centerStart);
  const centerAction = source.slice(centerStart, centerEnd);
  assert.match(centerAction, /startCamera\("place"\)/);
  assert.match(centerAction, /labelKey:\s*"add\.capture"/);
});

test("keys asynchronously loaded editing data to the active route", () => {
  assert.ok(source.includes("loadedEditing.placeId === editingPlaceId"));
  assert.ok(source.includes("setLoadedEditing({ placeId: editingPlaceId, place })"));
  assert.ok(!source.includes("setLoadedEditing(snapshotEditing)"));
});

test("uses compact dimensions for every Add Place text field", () => {
  assert.match(source, /compactField:\s*\{[\s\S]*?minHeight:\s*48/);
  assert.match(source, /compactFieldInput:\s*\{[\s\S]*?minHeight:\s*44/);
  assert.equal((source.match(/wrapperStyle=\{styles\.compactField\}/g) || []).length, 3);
  assert.equal((source.match(/style=\{styles\.compactFieldInput\}/g) || []).length, 3);
});

test("shows photo suggestions once in the active interface language", async () => {
  const helperSource = fs.readFileSync(path.join(root, "src/services/suggestionTerms.ts"), "utf8");
  const helperModuleUrl = `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(helperSource)).toString("base64")}`;
  const { getLocalizedSuggestionTerms } = await import(helperModuleUrl);
  const mixed = ["Dairy", "ألبان", "Detergents", "منظفات", "Frozen Food", "مجمدات", "Foodstuffs", "مواد غذائية"];

  assert.deepEqual(getLocalizedSuggestionTerms(mixed, "en"), ["Dairy", "Detergents", "Frozen Food", "Foodstuffs"]);
  assert.deepEqual(getLocalizedSuggestionTerms(mixed, "ar"), ["ألبان", "منظفات", "مجمدات", "مواد غذائية"]);
  assert.deepEqual(getLocalizedSuggestionTerms(["Dairy", "Dairy"], "ar"), ["Dairy"]);
  assert.match(source, /getLocalizedSuggestionTerms\(photoSuggestedCategories, i18n\.language\)/);
  assert.match(source, /getLocalizedSuggestionTerms\(photoSuggestedKeywords, i18n\.language\)/);
  assert.match(source, /visiblePhotoSuggestedCategories\.map/);
  assert.match(source, /visiblePhotoSuggestedKeywords\.map/);
});

test("asks photo extraction for one localized term per concept", () => {
  assert.match(photoExtractionSource, /Return each category and keyword concept once, in the app UI language/);
  assert.doesNotMatch(photoExtractionSource, /include useful bilingual category\/tag terms/);
});

test("keeps Contact and hours compact with balanced violet controls", () => {
  const contactStart = source.indexOf('{t("add.contactHours")}');
  const contactEnd = source.indexOf("{showOpenPicker", contactStart);
  const contact = source.slice(contactStart, contactEnd);
  const removeStart = contact.indexOf('accessibilityLabel={t("add.removePhone")}');
  const removeAction = contact.slice(removeStart, removeStart + 700);
  const timesStart = contact.indexOf('title={openTime || t("add.openTimeOptional")}');
  const times = contact.slice(timesStart);

  assert.equal(english["add.contactHoursHint"], "Optional details for calls and visits.");
  assert.equal(arabic["add.contactHoursHint"], "تفاصيل اختيارية للمكالمات والزيارات.");
  assert.match(removeAction, /size=\{28\}/);
  assert.match(removeAction, /style=\{styles\.fieldDeleteButton\}/);
  assert.match(contact, /style=\{styles\.contactAddButton\}/);
  assert.equal((contact.match(/variant="quiet"/g) || []).length, 3);
  assert.match(buttonSource, /ButtonVariant = [^;]*"quiet"/);
  assert.match(buttonSource, /quiet:\s*\{/);
  assert.doesNotMatch(times, /variant="ghost"/);
  assert.doesNotMatch(times, /variant="secondary"/);
});

test("uses an opaque quiet-button face so Android does not render an inner alpha band", () => {
  const quietStart = buttonSource.indexOf("quiet:");
  const quietEnd = buttonSource.indexOf("success:", quietStart);
  const quietPalette = buttonSource.slice(quietStart, quietEnd);

  assert.match(quietPalette, /gradient:\s*dark\s*\?\s*\["#[0-9A-Fa-f]{6}"/);
  assert.doesNotMatch(quietPalette, /gradient:[^\n]*rgba/);
});

test("status rectangle keeps location, name, and category icons without text", () => {
  const statusStart = source.indexOf("styles.statusIndicator");
  const statusEnd = source.indexOf("<IconButton", statusStart);
  assert.ok(statusStart >= 0 && statusEnd > statusStart);
  const status = source.slice(statusStart, statusEnd);

  assert.match(status, /<MapPin\b/);
  assert.match(status, /<Type\b/);
  assert.match(status, /<Tags\b/);
  assert.match(status, /placeName\.trim\(\)/);
  assert.match(status, /categories\.length/);
  assert.doesNotMatch(status, /<Text\b/);
  assert.doesNotMatch(source, /styles\.requirementSquare|styles\.requirementHalf/);
});
