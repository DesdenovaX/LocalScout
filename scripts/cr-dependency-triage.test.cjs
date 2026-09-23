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
  // remediated by forcing the fixed 2.0.4 release everywhere, inside the
  // Expo SDK 57 patch range.
  assert.equal(pkg.overrides?.["image-size"], "^2.0.4", "image-size override must be ^2.0.4");

  // No vulnerable 1.x copy may be installed anywhere in the lockfile.
  const lock = fs.readFileSync(path.join(root, "package-lock.json"), "utf8");
  assert.doesNotMatch(
    lock,
    /"image-size": \{\s*"version": "1\./,
    "no locked image-size 1.x copies may remain"
  );

  // The react-navigation chain advisory (decode-uri-component/query-string,
  // moderate percent-encoding DoS) is closed by the patched release bump:
  // the package is no longer anywhere in the lockfile, so no local patch or
  // override is needed. The app has no external navigation-link input.
  assert.doesNotMatch(lock, /"decode-uri-component"/, "the vulnerable decoder must not be reinstalled");

  // patch-package existed only for the two removed patches.
  assert.equal(pkg.devDependencies?.["patch-package"], undefined);
  assert.equal(pkg.scripts?.postinstall, undefined);
});
