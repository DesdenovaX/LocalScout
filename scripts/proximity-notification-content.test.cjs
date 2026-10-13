const test = require("node:test");
const assert = require("node:assert/strict");
const i18next = require("i18next");
const fs = require("node:fs");
const { functions, evaluate } = require("./test-support.cjs");
const en = require("../src/i18n/translations/en.json");
const ar = require("../src/i18n/translations/ar.json");

async function fixture(language, categoryTranslations = {}) {
  const i18n = i18next.createInstance();
  await i18n.init({
    resources: { en: { translation: en }, ar: { translation: ar } },
    lng: language, fallbackLng: "ar", interpolation: { escapeValue: false },
  });
  const created = [], saved = new Map();
  let enabled = true;
  const dependencies = {
    "../constants/categories": evaluate(fs.readFileSync("src/constants/categories.ts", "utf8")),
    "./termFormatting": evaluate(fs.readFileSync("src/services/termFormatting.ts", "utf8")),
    "./termTranslations": {
      getTermTranslationVersion: () => 0,
      getTermTranslationPair: value => categoryTranslations[value] ?? {},
      getTranslatedTerm: () => undefined,
      getTermSearchAliases: () => [],
    },
  };
  const categories = evaluate(fs.readFileSync("src/services/categoryLabels.ts", "utf8"), {
    require: id => { assert.ok(dependencies[id], `Unexpected dependency ${id}`); return dependencies[id]; },
  });
  const labels = functions("src/services/placeLabels.ts", [
    "getPlaceDisplayName", "cleanPlaceTerm", "firstCleanTerm", "isString",
    "getPlaceDisplayCategoryLabels", "getPlaceDirectoryCategoryTerms",
  ], categories);
  const api = functions("src/services/notifications.ts", [
    "NOTIFIED_KEY", "PROXIMITY_NOTIFICATION_COOLDOWN_MS", "inFlightProximityNotifications",
    "canNotify", "markNotified", "formatProximityDistance", "getProximityPlaceLabel", "notifyNearPlace",
  ], {
    i18n, Intl,
    storage: { getString: key => saved.get(key), set: (key, value) => saved.set(key, value) },
    Platform: { OS: "android" },
    isExplorerModeEnabled: () => enabled,
    cancelScheduledProximityNotifications: async () => {},
    requestNotificationPermission: async () => ({ granted: true }),
    getProximityNotificationSettings: () => ({ sound: "default" }),
    getProximityNotificationSoundFile: () => "localscout_default.mp3",
    getProximityNotificationChannelId: () => "nearby-default",
    ensureProximityNotificationChannel: async () => {},
    getPlaceDisplayName: labels.getPlaceDisplayName,
    getPlaceDisplayCategoryLabels: labels.getPlaceDisplayCategoryLabels,
    Notifications: {
      AndroidNotificationPriority: { HIGH: 1 },
      scheduleNotificationAsync: async value => { created.push(value); return "notification"; },
    },
  });
  return { api, created, i18n, setEnabled: value => { enabled = value; } };
}

const place = { id: "shop", name: "Corner Market", keywords: ["milk"], categories: ["محل بقالة"], location: { latitude: 30.00225, longitude: 31 } };
const item = { id: "item", serviceName: "Milk", notificationsEnabled: true };

test("English alert separates the needed item from the shop and measured distance", async () => {
  const f = await fixture("en");
  await f.api.notifyNearPlace(place, item, 249.6);
  const { content, trigger } = f.created[0];
  assert.equal(content.title, "You Need Milk");
  assert.equal(content.body, "Grocery Corner Market is 250 m nearby");
  assert.equal(content.sound, "localscout_default.mp3");
  assert.equal(trigger.channelId, "nearby-default");
  assert.equal(content.data.placeId, place.id);
  assert.equal(content.data.itemId, item.id);
  assert.equal(content.data.type, "proximity");
});

test("Arabic alert uses Arabic wording, numerals and units, including a mixed-language shop name", async () => {
  const f = await fixture("ar");
  await f.api.notifyNearPlace(place, { ...item, serviceName: "لبن" }, 249.6);
  assert.equal(f.created[0].content.title, "محتاج لبن");
  assert.equal(f.created[0].content.body, "\u200fمحل بقالة Corner Market على بُعد ٢٥٠ متر منك");
  assert.equal(f.api.formatProximityDistance(1200), "١٫٢ كم");
  assert.equal(f.api.formatProximityDistance(0), "٠ متر");
});

test("notifications use the current app language after a language change", async () => {
  const f = await fixture("en");
  await f.api.notifyNearPlace(place, item, 1000);
  assert.equal(f.created[0].content.body, "Grocery Corner Market is 1 km nearby");
  await f.i18n.changeLanguage("ar");
  await f.api.notifyNearPlace({ ...place, id: "other", name: "سوبر ماركت" }, { ...item, serviceName: "لبن" }, 350);
  assert.equal(f.created[1].content.title, "محتاج لبن");
  assert.equal(f.created[1].content.body, "\u200fمحل بقالة سوبر ماركت على بُعد ٣٥٠ متر منك");
});

test("foreground and background proximity scan passes the actual matched shop distance", async () => {
  const f = await fixture("en");
  const { distanceMeters } = functions("src/services/location.ts", ["distanceMeters"]);
  let distanceChecks = 0;
  const { checkProximityAtLocation } = functions("src/hooks/useProximityAlert.ts", [
    "checkProximityAtLocation", "getItemProximityTerms", "uniqueCleanTerms", "mergePlacesById",
  ], {
    isExplorerModeEnabled: () => true,
    useShoppingListStore: { getState: () => ({ getNotificationItems: () => [item] }) },
    usePlacesStore: { getState: () => ({ places: [] }) },
    loadNearbyPlacesFromDatabase: async () => [place, { ...place, id: "far", location: { latitude: 31, longitude: 31 } }],
    getProximityNotificationRange: () => 500,
    MANUAL_PLACE_VERIFICATION_RADIUS_METERS: 100,
    shouldOfferManualVerification: () => false,
    distanceMeters: (...args) => { distanceChecks++; return distanceMeters(...args); },
    getPlaceSearchTerms: () => ["milk"],
    getBestShoppingCategory: () => "milk",
    matchesKeyword: (value, terms) => terms.includes(value.toLowerCase()),
    notifyNearPlace: f.api.notifyNearPlace,
  });
  await checkProximityAtLocation({ latitude: 30, longitude: 31 });
  assert.equal(distanceChecks, 2, "compute distance once per shop");
  assert.equal(f.created.length, 1);
  assert.equal(f.created[0].content.body, "Grocery Corner Market is 250 m nearby");
});

test("user-defined category translations appear before the shop name in either language", async () => {
  for (const language of ["en", "ar"]) {
    const f = await fixture(language, { "Custom Grocery": { en: "Specialty Grocery", ar: "بقالة متخصصة" } });
    await f.api.notifyNearPlace({ ...place, categories: ["Custom Grocery", "Pharmacy"] }, item, 250);
    assert.equal(f.created[0].content.body, language === "en"
      ? "Specialty Grocery Corner Market is 250 m nearby"
      : "\u200fبقالة متخصصة Corner Market على بُعد ٢٥٠ متر منك");
  }
});

test("missing categories or shop names do not produce blank or duplicate category labels", async () => {
  const f = await fixture("en");
  await f.api.notifyNearPlace({ ...place, categories: [] }, item, 250);
  assert.equal(f.created[0].content.body, "Corner Market is 250 m nearby");
  await f.api.notifyNearPlace({ ...place, id: "unnamed", name: undefined }, item, 250);
  assert.equal(f.created[1].content.body, "Grocery is 250 m nearby");
  await f.api.notifyNearPlace({ ...place, id: "same", name: "Grocery" }, item, 250);
  assert.equal(f.created[2].content.body, "Grocery is 250 m nearby");
});

test("formatting changes preserve notification cooldown and the Explorer Mode guard", async () => {
  const f = await fixture("en");
  await Promise.all([
    f.api.notifyNearPlace(place, item, 250),
    f.api.notifyNearPlace(place, item, 250),
  ]);
  await f.api.notifyNearPlace(place, item, 250);
  assert.equal(f.created.length, 1);
  f.setEnabled(false);
  await f.api.notifyNearPlace({ ...place, id: "other" }, item, 250);
  assert.equal(f.created.length, 1);
});
