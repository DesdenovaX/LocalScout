const test = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("./voice-input-fixture.cjs");

// Reproduces the user's device report: after a pause of ~2s (under the 3s
// silence deadline) the recognizer's native cycle ends; when the user starts
// talking again the transcript shows ONLY the new words — the earlier text
// was replaced, not accumulated.
test("interim result after a pause replaces only the live segment, not the whole transcript", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("لحمه 10 كيلو", true);
  await f.advance(2000); // pause; native timeout fires below
  f.events.error({ error: "no-speech" });
  f.events.end(); // hook restarts recognition here
  await f.advance(300);
  // The recognizer's fresh session only knows the new words.
  await f.result("بطاطس 20 كيلو", false); // interim, not final
  assert.ok(
    String(f.getTranscript()).includes("لحمه 10 كيلو") && String(f.getTranscript()).includes("بطاطس"),
    `transcript replaced: ${f.getTranscript()}`
  );
});

test("final result after a pause accumulates with the earlier text", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("لحمه 10 كيلو", true);
  await f.advance(2000);
  f.events.error({ error: "no-speech" });
  f.events.end();
  await f.advance(300);
  await f.result("بطاطس 20 كيلو", true);
  await f.advance(3000);
  assert.deepEqual(f.delivered, ["لحمه 10 كيلو بطاطس 20 كيلو"]);
});
