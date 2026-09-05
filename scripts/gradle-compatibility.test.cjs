const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

test("project Gradle files use Gradle 10-compatible property assignment", () => {
  const rootBuild = read("android/build.gradle");
  const appBuild = read("android/app/build.gradle");

  const deprecatedPatterns = [
    [/maven\s*\{\s*url\s+['\"]/, "repository url"],
    [/^\s*ndkVersion\s+(?![=])/m, "ndkVersion"],
    [/^\s*namespace\s+(?![=])/m, "namespace"],
    [/^\s*signingConfig\s+(?![=])/m, "signingConfig"],
    [/^\s*shrinkResources\s+(?![=])/m, "shrinkResources"],
    [/^\s*crunchPngs\s+(?![=])/m, "crunchPngs"],
    [/^\s*useLegacyPackaging\s+(?![=])/m, "useLegacyPackaging"],
    [/^\s*ignoreAssetsPattern\s+(?![=])/m, "ignoreAssetsPattern"],
  ];

  for (const [pattern, name] of deprecatedPatterns) {
    assert.doesNotMatch(`${rootBuild}\n${appBuild}`, pattern, `${name} must use propName = value syntax`);
  }
});
