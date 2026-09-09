const test = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("./voice-input-fixture.cjs");

// Reproduces the Samsung Soda recognizer's actual behavior captured in device
// logs: every result is INTERIM (isFinal never true), partial results arrive
// per utterance with a leading space, and the final onResults() is EMPTY.
// The hook must accumulate each utterance when the next one begins.
test("samsung empty-final: partial utterances accumulate without any isFinal", async () => {
  const f = fixture();
  await f.voice.start();
  // Utterance 1: partials grow, onEndOfSpeech fires (never a final result).
  await f.result("10", false);
  await f.result("10 كيلو لحمه", false);
  f.events.speechend();
  await f.advance(5000); // silence deadline fires; session delivers item 1
  assert.deepEqual(f.delivered, ["10 كيلو لحمه"]);
});

test("second utterance during the same session keeps the first text", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("10 كيلو لحمه", false);
  f.events.speechend(); // onEndOfSpeech; no isFinal ever arrives (Samsung empties onResults)
  await f.advance(2000);
  // Second utterance arrives as a fresh interim stream after the restart.
  f.events.error({ error: "no-speech" });
  f.events.end();
  await f.advance(300);
  await f.result(" 20 كيلو بطاطس", false);
  f.events.speechend();
  await f.advance(3000);
  assert.equal(f.delivered.length, 1);
  assert.ok(f.delivered[0].includes("10 كيلو لحمه"), `first utterance lost: ${f.delivered[0]}`);
  assert.ok(f.delivered[0].includes("20 كيلو بطاطس"));
});
