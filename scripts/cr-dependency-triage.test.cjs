const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");

test("CR-26: image-size override applied and remaining advisories documented", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  // The high-severity image-size advisory (GHSA-w3rx-r6r6-pgpr, image
  // parser DoS — build-time asset processing path only, via RN
  // community-cli-plugin/metro; NOT the app's runtime photo import) is
  // remediated by forcing >=2.0.2 everywhere.
  assert.equal(pkg.overrides?.["image-size"], "^2.0.2", "image-size override must be ^2.0.2");

  // No vulnerable 1.x copy may be installed anywhere in the lockfile.
  const lock = fs.readFileSync(path.join(root, "package-lock.json"), "utf8");
  assert.doesNotMatch(
    lock,
    /"image-size": \{\s*"version": "1\./,
    "no locked image-size 1.x copies may remain"
  );

  // The remaining advisories are the Expo-pinned react-navigation chain
  // (decode-uri-component/query-string, moderate percent-encoding DoS) with
  // NO upstream fix available (audit reports fixAvailable:false) — accepted
  // as unreachable: no external navigation-link input exists in the app.
  // Revisit when Expo SDK 57 dependencies publish patched versions.
});
