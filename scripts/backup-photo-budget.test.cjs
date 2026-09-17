const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const test = require("node:test");
const assert = require("node:assert/strict");

const context = { exports: {} };
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("src/services/backupLimits.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } })
    .outputText,
  context
);
const { MAX_AGGREGATE_PHOTO_BYTES, base64ByteLength, reservePhotoBytes } = context.exports;
const base64OfBytes = (bytes) => "A".repeat(Math.ceil(bytes / 3) * 4);

test("base64 photo size is computed without decoding the payload", () => {
  assert.equal(base64ByteLength(base64OfBytes(300)), 300);
  assert.equal(base64ByteLength(""), 0);
});

test("photos fill the aggregate budget until it is exhausted", () => {
  const budget = { bytes: 0 };
  const photo = base64OfBytes(220 * 1024);
  let accepted = 0;
  while (reservePhotoBytes(budget, photo)) accepted += 1;
  assert.ok(accepted >= 18, `expected the budget to hold a full library, got ${accepted}`);
  assert.ok(budget.bytes <= MAX_AGGREGATE_PHOTO_BYTES, "the budget must never be exceeded");
});

test("a photo that does not fit is refused instead of throwing", () => {
  const budget = { bytes: MAX_AGGREGATE_PHOTO_BYTES - 1024 };
  assert.equal(reservePhotoBytes(budget, base64OfBytes(64 * 1024)), false);
  // The refusal must leave the budget untouched so later, smaller photos fit.
  assert.equal(budget.bytes, MAX_AGGREGATE_PHOTO_BYTES - 1024);
  const small = base64OfBytes(512);
  assert.ok(base64ByteLength(small) <= 1024, "the smaller fixture must fit the remaining room");
  assert.equal(reservePhotoBytes(budget, small), true);
});

test("the backup payload skips over-budget photos rather than failing the backup", () => {
  const source = fs.readFileSync("src/services/backup.ts", "utf8");
  const toBackupPlace = source.slice(
    source.indexOf("async function placeToBackupPlace"),
    source.indexOf("async function backupPlaceToPlace")
  );
  assert.match(toBackupPlace, /reservePhotoBytes\(budget, backupPhoto\.base64\)/);
  assert.doesNotMatch(toBackupPlace, /throw new Error\("BACKUP_TOO_LARGE"\)/, "an oversized photo must never abort the whole backup");
});
