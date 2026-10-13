const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const apk = process.env.LOCALSCOUT_OPTIMIZED_APK || path.join(root, "android/app-build/outputs/apk/preview/app-preview.apk");
const mappingDirectory = path.join(root, "android/app-build/outputs/mapping/preview");
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT ||
  (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android/Sdk"));
const buildTools = sdk && path.join(sdk, "build-tools");
const aaptName = process.platform === "win32" ? "aapt2.exe" : "aapt2";
const versions = buildTools && fs.existsSync(buildTools)
  ? fs.readdirSync(buildTools).filter((version) => fs.existsSync(path.join(buildTools, version, aaptName)))
      .sort((left, right) => right.localeCompare(left, undefined, { numeric: true }))
  : [];
const aapt = versions.length ? path.join(buildTools, versions[0], aaptName) : undefined;

// These checks inspect the actual optimized APK, rather than its source XML.
// Build a preview first; ordinary fresh-checkout JS tests can run without an SDK.
test("optimized APK retains the notification sound resolved by name from JavaScript", {
  skip: !fs.existsSync(apk) || !aapt ? "Build an optimized preview APK with an Android SDK first" : false,
}, () => {
  const resources = execFileSync(aapt, ["dump", "resources", apk], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  assert.ok(/\braw\/localscout_default\b/.test(resources), "Resource shrinking must preserve the bundled notification sound");
});

test("built preview's merged R8 configuration permits optimization, shrinking and obfuscation", {
  skip: !fs.existsSync(path.join(mappingDirectory, "configuration.txt")) ? "Build an optimized preview APK first" : false,
}, () => {
  const configuration = fs.readFileSync(path.join(mappingDirectory, "configuration.txt"), "utf8");
  assert.match(configuration, /proguard-android-optimize\.txt/);
  assert.doesNotMatch(configuration, /^\s*-(?:dontoptimize|dontobfuscate|dontshrink)\b/m);
  assert.ok(fs.statSync(path.join(mappingDirectory, "mapping.txt")).size > 0, "R8 must generate a deobfuscation mapping");
});
