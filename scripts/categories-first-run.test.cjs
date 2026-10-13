const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/services/categories.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function loadCategories({ legacy, rows = [], initialized = false } = {}) {
  let savedRows = [...rows];
  let isInitialized = initialized;
  const mocks = {
    "../constants/categories": { CATEGORY_ALIASES: {} },
    "./appDatabase": {
      loadManagedTermsSync: (_type, fallback) => {
        if (!isInitialized && savedRows.length === 0) {
          savedRows = [...fallback];
          isInitialized = true;
        }
        return [...savedRows];
      },
      replaceManagedTermsSync: (_type, terms) => {
        savedRows = [...terms];
        isInitialized = true;
      },
    },
    "./storage": { readJson: (_key, fallback) => legacy ?? fallback },
    "./termFormatting": {
      formatCustomTerm: (value) => value.trim().replace(/\s+/g, " "),
      getTermIdentityKey: (value) => value.toLowerCase(),
      getTermCompactIdentityKey: (value) => value.toLowerCase().replace(/\s+/g, ""),
    },
    "./termTranslations": { getTermSearchAliases: () => [] },
  };
  const mod = { exports: {} };
  new Function("require", "module", "exports", compiled)((id) => mocks[id], mod, mod.exports);
  return { api: mod.exports, getRows: () => [...savedRows] };
}

test("fresh installs keep managed categories empty until the user adds one", () => {
  const { api, getRows } = loadCategories();
  assert.deepEqual(api.getManagedCategories(), []);
  assert.deepEqual(getRows(), []);

  assert.deepEqual(api.saveManagedCategories(["صيدلية"]), ["صيدلية"]);
  assert.deepEqual(api.getManagedCategories(), ["صيدلية"]);

  assert.deepEqual(api.saveManagedCategories([]), []);
  assert.deepEqual(api.getManagedCategories(), []);
});

test("existing category data survives the new first-run default", () => {
  assert.deepEqual(loadCategories({ legacy: ["Bakery"] }).api.getManagedCategories(), ["Bakery"]);
  assert.deepEqual(loadCategories({ rows: ["Pharmacy"], initialized: true }).api.getManagedCategories(), ["Pharmacy"]);
});
