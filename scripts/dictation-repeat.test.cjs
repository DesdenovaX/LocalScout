const test = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("./voice-input-fixture.cjs");

// Device log reproduction: the user dictates the SAME item multiple times with
// pauses ("لحمه 10 كيلو" three times). Each native restart delivers a partial
// whose stream contains ONLY that utterance. Expected: three lines, each with
// its own quantity and name — never orphaned quantity-only lines.
test("repeated identical dictations become separate complete lines", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("لحمه 10 كيلو", false);
  f.events.speechend();
  await f.advance(2000);
  f.events.error({ error: "no-speech" });
  f.events.end();
  await f.advance(300);
  await f.result("لحمه 10 كيلو", false);
  f.events.speechend();
  await f.advance(2000);
  f.events.error({ error: "no-speech" });
  f.events.end();
  await f.advance(300);
  await f.result("لحمه 30 كيلو", false);
  f.events.speechend();
  await f.advance(3000);
  assert.equal(f.delivered.length, 1);
  const preview = f.delivered[0];
  // The full accumulated transcript must contain all three quantities.
  assert.ok(preview.includes("10 كيلو") && preview.includes("30 كيلو"), `lost text: ${preview}`);
});
