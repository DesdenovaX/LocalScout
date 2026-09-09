const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const decode = require("decode-uri-component");
test("patched query decoder preserves normal URLs, Arabic, emoji and plus handling", () => {
  for (const value of ["hello", "مرحبا", "😀", "a+b %"]) assert.equal(decode(encodeURIComponent(value)), value);
  assert.equal(decode("hello+world"), "hello world");
  assert.throws(() => decode(null), TypeError);
});
test("malformed URI input stays literal and finishes within a bounded subprocess deadline", () => {
  const program = "const d=require('decode-uri-component');const s='%FF'.repeat(20000)+'%E2%82';if(d(s)!==s)process.exit(1);";
  execFileSync(process.execPath, ["-e", program], { cwd: require("node:path").resolve(__dirname, ".."), timeout: 3000 });
  assert.equal(decode("a%FF%41"), "a%FF%41");
});
