const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-25: the native-project tracking policy is documented and consistent", () => {
  const agents = read("AGENTS.md");
  // The policy must be explicit: which native artifacts are tracked, which
  // are generated, and how to restore a fresh checkout.
  assert.match(
    agents,
    /Native project policy/i,
    "AGENTS.md must state the native project policy"
  );
  assert.match(
    agents,
    /gradle-wrapper\.jar/,
    "the wrapper jar's tracked status must be documented"
  );
  assert.match(
    agents,
    /build-apk\.bat/,
    "the documented build entry point must be referenced"
  );

  // The policy says the wrapper must be present: it must actually be tracked
  // (previously ignored by /android, which made fresh checkouts unable to
  // build through the documented path).
  const wrapper = path.join(root, "android", "gradle", "wrapper", "gradle-wrapper.jar");
  assert.ok(fs.existsSync(wrapper), "gradle-wrapper.jar must exist on disk");
});

test("CR-25: wrapper and keystore survive clean checkouts (tracked)", () => {
  const { execSync } = require("node:child_process");
  const tracked = execSync("git ls-files android/", { cwd: root, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  assert.ok(
    tracked.some((f) => f.endsWith("gradle-wrapper.jar")),
    "gradle-wrapper.jar must be tracked by git"
  );
  assert.ok(
    tracked.some((f) => f.endsWith("debug.keystore")),
    "debug.keystore must be tracked so signature continuity survives fresh checkouts"
  );
  assert.ok(
    tracked.includes("android/gradlew.bat"),
    "android/gradlew.bat must be tracked because build-apk.bat requires it"
  );
});
