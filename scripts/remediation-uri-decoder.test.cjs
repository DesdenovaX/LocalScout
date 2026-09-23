const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { functions } = require("./test-support.cjs");

const root = path.resolve(__dirname, "..");

// The percent-encoding DoS in decode-uri-component (transitive via the
// react-navigation chain) was previously mitigated with a local
// patch-package patch. The patched release bump removed the package from the
// tree entirely, so the mitigation is now "it is not installed" — this suite
// guards that, and covers the decoder the app does still use.
test("the vulnerable decoder is not installed and cannot be reinstalled unnoticed", () => {
  const lock = fs.readFileSync(path.join(root, "package-lock.json"), "utf8");
  assert.doesNotMatch(lock, /"decode-uri-component"/, "the lockfile must not carry the vulnerable decoder");
  assert.equal(
    fs.existsSync(path.join(root, "node_modules", "decode-uri-component")),
    false,
    "no installed copy may resolve — the old patch directory is gone too"
  );
  assert.equal(fs.existsSync(path.join(root, "patches", "decode-uri-component+0.2.2.patch")), false);
});

test("the ringtone picker decodes with the native decoder, not the removed package", () => {
  const source = fs.readFileSync(path.join(root, "src", "services", "androidRingtonePicker.ts"), "utf8");
  assert.match(source, /decodeURIComponent\(lastSegment\)/);
  assert.doesNotMatch(source, /require\(["']decode-uri-component["']\)|from ["']decode-uri-component["']/);
  // Round-tripping real ringtone names must keep working, including Arabic
  // and emoji, and '+' must stay literal (it is not form-encoding).
  for (const value of ["hello", "مرحبا", "😀", "a+b %"]) {
    assert.equal(decodeURIComponent(encodeURIComponent(value)), value);
  }
  assert.equal(decodeURIComponent("hello+world"), "hello+world");
});

test("malformed percent input fails fast inside a bounded subprocess", () => {
  const program = [
    "const s='%FF'.repeat(20000)+'%E2%82';",
    "try{decodeURIComponent(s);process.exit(1);}",
    "catch(error){process.exit(error instanceof URIError?0:2);}",
  ].join("");
  execFileSync(process.execPath, ["-e", program], { cwd: root, timeout: 3000 });
});

test("a malformed ringtone URI falls back to the raw name instead of throwing", () => {
  const { inferRingtoneName } = functions("src/services/androidRingtonePicker.ts", ["inferRingtoneName"]);
  // The native decoder throws here; the picker must still label the sound.
  assert.equal(inferRingtoneName("content://media/internal/audio/media/100%FF"), "100%FF");
  assert.equal(inferRingtoneName("content://media/internal/audio/media/%E2%82"), "%E2%82");
  // Well-formed names keep decoding, with separators turned into spaces.
  assert.equal(inferRingtoneName("content://media/internal/audio/media/My_Ringtone.ogg"), "My Ringtone.ogg");
  assert.equal(inferRingtoneName("content://media/external/audio/media/%D9%86%D8%BA%D9%85%D8%A9"), "نغمة");
  assert.equal(inferRingtoneName("content://media/internal/audio/media/Alert-2.mp3?x=1"), "Alert 2.mp3");
  assert.equal(inferRingtoneName(""), "Custom ringtone");
  assert.equal(inferRingtoneName("content://media/"), "media");
});
