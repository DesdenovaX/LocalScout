const test = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("./voice-input-fixture.cjs");

// Device log reproduction (Samsung): onEndOfSpeech fires BEFORE the item name
// is transcribed. The partial "10 كيلو" arrives, then onEndOfSpeech, then the
// name arrives in a LATER partial of the same utterance: "10 كيلو لحمه".
// Locking the segment at onEndOfSpeech orphans the quantity from its name.
test("a name that arrives after onEndOfSpeech stays with its quantity", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("10 كيلو", false); // quantity first
  f.events.speechend(); // onEndOfSpeech fires here (device behavior)
  await f.result("10 كيلو لحمه", false); // same utterance revised with the name
  await f.advance(3000);
  assert.equal(f.delivered.length, 1);
  const preview = f.delivered[0];
  assert.ok(preview.includes("10 كيلو"), `quantity lost: ${preview}`);
  assert.ok(/لحمه/.test(preview), `name missing after onEndOfSpeech: ${preview}`);
});

test("a later different utterance is still separated and both survive", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("10 كيلو", false);
  f.events.speechend();
  await f.result("10 كيلو لحمه", false);
  await f.advance(2000);
  f.events.error({ error: "no-speech" });
  f.events.end();
  await f.advance(300);
  await f.result("20 كيلو بطاطس", false);
  await f.advance(3000);
  const preview = f.delivered[0];
  assert.ok(preview.includes("10 كيلو") && preview.includes("لحمه"), `first item lost: ${preview}`);
  assert.ok(preview.includes("20 كيلو") && preview.includes("بطاطس"), `second item lost: ${preview}`);
});
