const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const test = require("node:test");
const assert = require("node:assert/strict");
const context = { exports: {}, TextDecoder };
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync("src/services/backupLimits.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } })
    .outputText,
  context
);
const { utf8ByteLength, assertTextBudget, readBoundedResponse } = context.exports;
test("backup byte budgets count Arabic and supplementary Unicode correctly", () => {
  for (const value of ["hello", "مرحبا", "😀", "x😀م"]) assert.equal(utf8ByteLength(value), Buffer.byteLength(value));
  assert.throws(() => assertTextBudget("😀", 3), /BACKUP_TOO_LARGE/);
  assert.doesNotThrow(() => assertTextBudget("😀", 4));
});
test("streaming download enforces actual bytes even with a false content length", async () => {
  let canceled = false;
  const response = new Response(
    new ReadableStream({
      start(c) {
        c.enqueue(new Uint8Array(5));
        c.enqueue(new Uint8Array(5));
      },
      cancel() {
        canceled = true;
      },
    }),
    { headers: { "content-length": "1" } }
  );
  await assert.rejects(readBoundedResponse(response, 8), /BACKUP_TOO_LARGE/);
  assert.equal(canceled, true);
});
test("stream decoding preserves a UTF-8 character split across chunks", async () => {
  const bytes = new TextEncoder().encode("م😀");
  const response = new Response(
    new ReadableStream({
      start(c) {
        for (const byte of bytes) c.enqueue(new Uint8Array([byte]));
        c.close();
      },
    })
  );
  assert.equal(await readBoundedResponse(response, bytes.length), "م😀");
});
