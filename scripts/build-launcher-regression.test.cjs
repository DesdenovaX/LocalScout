const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = process.cwd();
const launcher = fs.readFileSync(path.join(root, "build-apk.bat"), "utf8");
const appBuild = fs.readFileSync(path.join(root, "android/app/build.gradle"), "utf8");

test("Preview uses a fresh generated app-build root instead of the ACL-broken tree", () => {
  assert.match(appBuild, /layout\.buildDirectory\.set\(file\("\$\{rootDir\}\/app-build"\)\)/);
  assert.match(appBuild, /buildStagingDirectory\s*=\s*file\("\$\{rootDir\}\/app-cxx"\)/);
  assert.match(launcher, /android\\app-build\\outputs\\apk\\preview\\app-preview\.apk/);
  assert.doesNotMatch(launcher, /android\\app\\build\\outputs\\apk\\preview\\app-preview\.apk/);
  assert.match(appBuild, /Windows ACL/);
});

test("launcher preserves a failed Gradle result and does not install an older APK", () => {
  assert.match(launcher, /No new APK was installed/);
  assert.match(launcher, /if not "%BUILD_RESULT%"=="0" goto fail/);
  assert.match(launcher, /if errorlevel 1 goto fail/);
});
