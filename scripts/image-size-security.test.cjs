const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const patchPath = path.join(root, "patches/image-size+2.0.2.patch");

test("image-size advisory is scoped to a local patch, without an Expo/RN upgrade", () => {
  assert.equal(packageJson.overrides["image-size"], "^2.0.2");
  assert.ok(fs.existsSync(patchPath));
  assert.equal(packageJson.dependencies.expo, "~57.0.21");
  assert.equal(packageJson.dependencies["react-native"], "0.86.3");
});

test("patched image-size malformed container inputs terminate in a bounded subprocess", () => {
  const script = `
    const { ICNS } = require('image-size/types/icns');
    const { HEIF } = require('image-size/types/heif');
    const { JXL } = require('image-size/types/jxl');
    const icns = Buffer.from([0x69,0x63,0x6e,0x73,0,0,0,16,0x49,0x43,0x4f,0x4e,0,0,0,0]);
    try { ICNS.calculate(icns); } catch {}

    const heif = Buffer.alloc(64);
    heif.writeUInt32BE(64, 0); heif.write('meta', 4);
    heif.writeUInt32BE(52, 12); heif.write('iprp', 16);
    heif.writeUInt32BE(40, 20); heif.write('ipco', 24);
    heif.writeUInt32BE(0, 28); heif.write('ispe', 32);
    heif.writeUInt32BE(640, 40); heif.writeUInt32BE(480, 44);
    try { HEIF.calculate(heif); } catch {}

    const jxl = Buffer.from([0,0,0,0,0x6a,0x78,0x6c,0x70]);
    try { JXL.calculate(jxl); } catch {}
  `;
  execFileSync(process.execPath, ["-e", script], { cwd: root, timeout: 5000 });
});
