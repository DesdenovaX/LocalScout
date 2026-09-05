const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const v8 = require("node:v8");

const METRO_FILE_MAP_PREFIX = "metro-file-map-expo-";

function removeCorruptMetroFileMapCaches(tempDir = os.tmpdir(), log = console.log) {
  let entries;
  try {
    entries = fs.readdirSync(tempDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const removed = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.startsWith(METRO_FILE_MAP_PREFIX)) {
      continue;
    }

    const cachePath = path.join(tempDir, entry.name);
    try {
      v8.deserialize(fs.readFileSync(cachePath));
    } catch {
      try {
        fs.unlinkSync(cachePath);
        removed.push(cachePath);
        log(`Removed corrupt Metro file-map cache: ${cachePath}`);
      } catch (error) {
        log(`WARNING: Could not remove corrupt Metro file-map cache: ${cachePath} (${error.message})`);
      }
    }
  }

  return removed;
}

if (require.main === module) {
  removeCorruptMetroFileMapCaches();
}

module.exports = { removeCorruptMetroFileMapCaches };
