const assert = require("node:assert/strict");
const { Buffer } = require("node:buffer");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const v8 = require("node:v8");

const { removeCorruptMetroFileMapCaches } = require("./metro-cache-guard.cjs");

test("removes only corrupt Expo Metro file-map cache files", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "localscout-metro-cache-test-"));
  const corrupt = path.join(tempDir, "metro-file-map-expo-corrupt");
  const valid = path.join(tempDir, "metro-file-map-expo-valid");
  const unrelated = path.join(tempDir, "other-cache");

  try {
    fs.writeFileSync(corrupt, Buffer.from("not-v8-data"));
    fs.writeFileSync(valid, v8.serialize({ files: ["index.ts"] }));
    fs.writeFileSync(unrelated, Buffer.from("not-v8-data"));

    const removed = removeCorruptMetroFileMapCaches(tempDir, () => {});

    assert.deepEqual(removed, [corrupt]);
    assert.equal(fs.existsSync(corrupt), false);
    assert.equal(fs.existsSync(valid), true);
    assert.equal(fs.existsSync(unrelated), true);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("does nothing when the Metro file-map cache directory contains no matching files", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "localscout-metro-cache-test-"));

  try {
    assert.deepEqual(
      removeCorruptMetroFileMapCaches(tempDir, () => {}),
      []
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
