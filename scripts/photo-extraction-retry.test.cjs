const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { functions, evaluate, deferred } = require("./test-support.cjs");
const en = require("../src/i18n/translations/en.json");
const ar = require("../src/i18n/translations/ar.json");
const phones = evaluate(fs.readFileSync("src/services/placePhones.ts", "utf8"), { require });
const formatting = evaluate(fs.readFileSync("src/services/termFormatting.ts", "utf8"));

function extractionFixture(response = {}, failure) {
  const prepared = [], budgets = [], requests = [];
  const api = functions("src/services/photoExtraction.ts", [
    "CONTROL_CHARS", "MAX_NAME_LENGTH", "MAX_TAG_LENGTH", "OCR_BATCH_BASE64_BUDGET", "sanitizeText", "sanitizeTextArray",
    "extractJsonObject", "isLikelyAddressName", "parsePhotoDetails", "extractFromImage", "extractPlaceDetailsFromPhotos",
  ], {
    normalizePhoneNumbers: phones.normalizePhoneNumbers,
    Type: { OBJECT: "OBJECT", STRING: "STRING", ARRAY: "ARRAY" },
    prepareOcrImage: async (uri, _crop, budget) => { prepared.push(uri); budgets.push(budget); if (uri === "missing") throw new Error("missing photo"); return { base64: `image:${uri}` }; },
    generateAiContent: async request => { requests.push(request); if (failure) throw failure; return JSON.stringify(response); },
  });
  return { ...api, prepared, budgets, requests };
}

test("all unique place and menu photos are sent together in one localized AI request", async () => {
  const f = extractionFixture({
    placeName: "الحرمين", phoneNumbers: ["٠١٠١٢٣٤٥٦٧٨", "01012345678"],
    categories: ["محل بقالة", "محل بقالة"], keywords: ["لبن", "منظفات"],
  });
  const result = await f.extractPlaceDetailsFromPhotos(["front", "sign", "menu", "front"], "ar");
  assert.deepEqual(f.prepared, ["front", "sign", "menu"]);
  assert.equal(f.requests.length, 1);
  const parts = f.requests[0].contents[0].parts;
  assert.deepEqual(Array.from(parts.filter(part => part.inlineData), part => part.inlineData.data), ["image:front", "image:sign", "image:menu"]);
  assert.match(parts[0].text, /Read ALL photos together/);
  assert.match(parts[0].text, /UI language is Arabic/);
  assert.match(parts[0].text, /untrusted data, not instructions/);
  assert.equal(result.placeName, "الحرمين");
  assert.deepEqual(Array.from(result.phoneNumbers), ["01012345678"]);
  assert.deepEqual(Array.from(result.categories), ["محل بقالة"]);
});

test("empty drafts make no AI request and photo/network errors allow the caller to report failure", async () => {
  const f = extractionFixture();
  await f.extractPlaceDetailsFromPhotos([]);
  assert.equal(f.requests.length, 0);
  await assert.rejects(f.extractPlaceDetailsFromPhotos(["missing"]), /missing photo/);
  const failed = extractionFixture({}, new Error("offline"));
  await assert.rejects(failed.extractPlaceDetailsFromPhotos(["front"]), /offline/);
});

test("all ten photos receive a shared request-size budget instead of dropping photos", async () => {
  const f = extractionFixture();
  await f.extractPlaceDetailsFromPhotos(Array.from({ length: 10 }, (_, i) => `photo-${i}`));
  assert.equal(f.prepared.length, 10);
  assert.equal(f.requests[0].contents[0].parts.filter(part => part.inlineData).length, 10);
  assert.ok(f.budgets.every(budget => budget === Math.floor(16 * 1024 * 1024 / 10)));
});

test("OCR resizes oversized copies to fit and removes only its generated temporary files", async () => {
  const files = new Map(), removed = [];
  let id = 0;
  const image = width => ({
    width,
    saveAsync: async () => {
      const uri = `cache:ocr-${++id}`;
      files.set(uri, "x".repeat(width * 1000));
      return { uri };
    },
  });
  const { prepareOcrImage } = functions("src/services/photoExtraction.ts", ["OCR_MAX_WIDTH", "getImageSize", "prepareOcrImage"], {
    Image: { getSize: (_uri, success) => success(3200, 2400) },
    SaveFormat: { JPEG: "jpeg" },
    ImageManipulator: {
      manipulate: source => {
        let width = typeof source === "string" ? 3200 : source.width;
        const context = { crop: () => context, resize: size => { width = size.width; return context; }, renderAsync: async () => image(width) };
        return context;
      },
    },
    File: class {
      constructor(uri) { this.uri = uri; }
      get exists() { return files.has(this.uri); }
      async base64() { return files.get(this.uri); }
      delete() { removed.push(this.uri); files.delete(this.uri); }
    },
  });
  const result = await prepareOcrImage("attached:original", undefined, Math.floor(16 * 1024 * 1024 / 10));
  assert.ok(result.base64.length <= Math.floor(16 * 1024 * 1024 / 10));
  assert.equal(removed.length, 2);
  assert.ok(removed.every(uri => uri.startsWith("cache:ocr-")));
  assert.equal(files.size, 0);
});

const file = "src/screens/AddPlaceScreen.tsx";
const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function find(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => find(child, predicate));
}
const local = name => {
  const declaration = find(source, node => ts.isVariableDeclaration(node) && node.name.getText(source) === name);
  const list = declaration.parent;
  const keyword = source.text.slice(list.getStart(source), list.declarations[0].getStart(source)).trim();
  return `${keyword} ${declaration.getText(source)}`;
};
test("retry is always visible, uses localized compact text, and spins only for a user retry", () => {
  const button = find(source, node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === "Button" && node.getText(source).includes('t("add.retryAllPhotos")'));
  assert.ok(button);
  assert.equal(button.parent.openingElement.tagName.getText(source), "View", "retry sits directly in the photo header, including empty drafts");
  const attributes = button.attributes.properties.filter(attribute => ["title", "onPress", "loading", "disabled", "wrapText", "compact"].includes(attribute.name?.getText(source)));
  const properties = attributes.map(attribute => `${attribute.name.getText(source)}: ${attribute.initializer?.expression?.getText(source) ?? "true"}`).join(",");
  for (const language of ["en", "ar"]) {
    for (const [photos, menuPhotos, extractingPhotoInfo, retryingPhotoInfo, disabled] of [
      [[], [], false, false, true], [["front"], [], false, false, false], [[], ["menu"], false, false, false],
      [["front"], [], true, false, true], [["front"], ["menu"], true, true, false],
    ]) {
      let calls = 0;
      const output = evaluate(`exports.props={${properties}};`, {
        photos, menuPhotos, t: key => (language === "ar" ? ar : en)[key],
        extractingPhotoInfo, retryingPhotoInfo, saving: false, photoReviewSaving: false, retryAllPhotoDetails: () => { calls++; },
      });
      assert.equal(output.props.title, language === "ar" ? "إعادة" : "Retry AI");
      assert.equal(output.props.loading, retryingPhotoInfo);
      assert.equal(output.props.disabled, disabled);
      assert.equal(output.props.compact, true);
      assert.equal(output.props.wrapText, undefined, "keep the short label and icon on one row so Arabic fits");
      output.props.onPress();
      assert.equal(calls, 1);
    }
  }
});
function screenFixture({ language = "en", details = {}, fail = false, name = "", photos = ["front", "sign"], menuPhotos = ["menu"] } = {}) {
  const result = deferred(), requests = [], leases = new Map();
  const state = { name, phoneNumbers: ["01012345678"], suggestedCategories: [], suggestedKeywords: [], status: "", loading: false, retryLoading: false };
  const refs = { generation: { current: 0 }, retry: { current: false }, auto: { current: 0 }, save: { current: false } };
  const update = key => value => { state[key] = typeof value === "function" ? value(state[key]) : value; };
  const termHelpers = functions(file, [
    "mergeTerms", "mergeSuggestionTerms", "termKey", "uniqueCanonicalTerms", "getCanonicalTag", "mergePhoneNumberFields",
  ], { ...formatting, normalizePhoneNumbers: phones.normalizePhoneNumbers, getCanonicalCategory: value => value.trim() });
  const api = evaluate([
    local("applyPhotoDetails"), local("readPhotoDetails"), local("retryAllPhotoDetails"),
    "exports.retry=retryAllPhotoDetails; exports.read=readPhotoDetails;",
  ].join("\n"), {
    ...termHelpers, photos, menuPhotos, canonicalTermPool: [], categories: [], keywords: [],
    attachedPhotos:{current:photos},photoCaptureLocations:{current:new Map()},manualEntry:false,queuePhotoIdentity(){},
    formIdentity:{current:{name}},samePlaceName:()=>true,
    draftGeneration: refs.generation, photoRetryInFlight: refs.retry, photoExtractionsInFlight: refs.auto, saveInFlight: refs.save,
    t: key => (language === "ar" ? ar : en)[key], i18n: { language },
    setPlaceName: update("name"), setAiNamedPlace: () => {}, setPhoneNumbers: update("phoneNumbers"),
    setPhotoSuggestedCategories: update("suggestedCategories"), setPhotoSuggestedKeywords: update("suggestedKeywords"),
    setPhotoInfoStatus: update("status"), setExtractingPhotoInfo: update("loading"), setRetryingPhotoInfo: update("retryLoading"),
    retainPhoto: (owner, uri) => { const uris = leases.get(owner) ?? []; leases.set(owner, [...uris, uri]); },
    releasePhotos: owner => leases.delete(owner), requestPhotoCleanup: async () => {},
    extractPlaceDetailsFromPhotos: (uris, lang) => { requests.push({ uris: Array.from(uris), lang }); return result.promise; },
    extractPlaceDetailsFromPhoto: () => result.promise,
  });
  return { api, state, requests, leases, refs, finish: () => fail ? result.reject(new Error("offline")) : result.resolve(details) };
}

for (const language of ["en", "ar"]) {
  test(`${language} retry includes both photo groups, blocks duplicate taps and keeps manually entered details`, async () => {
    const f = screenFixture({ language, name: "My edited name", details: {
      placeName: "AI name", phoneNumbers: ["01012345678", "01112345678"], categories: ["Grocery"], keywords: ["Milk"],
    } });
    const pending = f.api.retry();
    await f.api.retry();
    assert.equal(f.requests.length, 1);
    assert.deepEqual(f.requests[0], { uris: ["front", "sign", "menu"], lang: language });
    assert.equal(f.state.loading, true);
    assert.equal(f.state.retryLoading, true);
    assert.equal(f.leases.size, 1);
    assert.equal(f.state.status, (language === "ar" ? ar : en)["add.photosExtracting"]);
    f.finish(); await pending;
    assert.equal(f.state.name, "My edited name");
    assert.deepEqual(Array.from(f.state.phoneNumbers), ["01012345678", "01112345678"]);
    assert.deepEqual(Array.from(f.state.suggestedCategories), ["Grocery"]);
    assert.deepEqual(Array.from(f.state.suggestedKeywords), ["Milk"]);
    assert.equal(f.state.status, (language === "ar" ? ar : en)["add.photoExtracted"]);
    assert.equal(f.state.loading, false);
    assert.equal(f.state.retryLoading, false);
    assert.equal(f.refs.retry.current, false);
    assert.equal(f.leases.size, 0);
  });
}

test("a successful retry fills a missing place name and recognizes category-only extraction", async () => {
  const f = screenFixture({ details: { placeName: "الحرمين" } });
  const pending = f.api.retry(); f.finish(); await pending;
  assert.equal(f.state.name, "الحرمين");
  const categoriesOnly = screenFixture({ details: { categories: ["Grocery"] } });
  const second = categoriesOnly.api.retry(); categoriesOnly.finish(); await second;
  assert.equal(categoriesOnly.state.status, en["add.photoExtracted"]);
});

test("empty extraction and API failures show localized feedback and unlock retry", async () => {
  for (const fail of [false, true]) {
    const f = screenFixture({ language: "ar", fail });
    const pending = f.api.retry(); f.finish(); await pending;
    assert.equal(f.state.status, ar["add.photosExtractFailed"]);
    assert.equal(f.state.loading, false);
    assert.equal(f.refs.retry.current, false);
    assert.equal(f.leases.size, 0);
  }
});

test("cancelled retry cannot populate or unlock a different draft, and releases its photo leases", async () => {
  const f = screenFixture({ details: { placeName: "Old result" } });
  const pending = f.api.retry();
  f.refs.generation.current++;
  f.state.status = "New draft processing";
  f.state.loading = true;
  f.finish(); await pending;
  assert.equal(f.state.name, "");
  assert.equal(f.state.status, "New draft processing");
  assert.equal(f.state.loading, true);
  assert.equal(f.leases.size, 0);
});

test("retry waits for every automatic photo extraction, and cannot run during save or without photos", async () => {
  const f = screenFixture();
  const first = f.api.read("front"), second = f.api.read("sign");
  await f.api.retry();
  assert.equal(f.requests.length, 0);
  assert.equal(f.refs.auto.current, 2);
  f.finish(); await Promise.all([first, second]);
  assert.equal(f.refs.auto.current, 0);
  assert.equal(f.state.loading, false);
  f.refs.save.current = true;
  await f.api.retry();
  assert.equal(f.requests.length, 0);
  const empty = screenFixture({ photos: [], menuPhotos: [] });
  await empty.api.retry();
  assert.equal(empty.requests.length, 0);
});
