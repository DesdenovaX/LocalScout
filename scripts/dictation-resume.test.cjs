const test = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("./voice-input-fixture.cjs");

test("speech resumed after a native timeout keeps the earlier transcript", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("لحمه 10 كيلو", true);
  await f.advance(2000); // pause past the native no-speech timeout
  f.events.error({ error: "no-speech" });
  f.events.end(); // native cycle ends; recognition must resume for new speech
  await f.result("بطاطس 20 كيلو", true);
  assert.ok(String(f.getTranscript()).includes("لحمه 10 كيلو"), `accumulated text lost: ${f.getTranscript()}`);
  assert.ok(String(f.getTranscript()).includes("بطاطس 20 كيلو"));
});

test("recognition restarts after a native end even when text is pending", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("milk", true);
  f.events.end();
  await f.advance(300);
  assert.ok(f.starts() >= 2, `recognition did not resume after native end: ${f.starts()} starts`);
});

test("a resumed session still finishes after the silence deadline", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("milk", true);
  f.events.end();
  await f.advance(300); // restart happens
  await f.advance(3000); // silence deadline from the original speech end
  assert.deepEqual(f.delivered, ["milk"], "deadline must fire despite the restart");
});
