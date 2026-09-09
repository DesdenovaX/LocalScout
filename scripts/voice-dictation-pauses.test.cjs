const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluate, tick } = require("./test-support.cjs");
function fixture() {
  const events = {},
    timers = new Map(),
    delivered = [];
  let now = 0,
    id = 0,
    transcript = "",
    stateIndex = 0,
    starts = 0;
  const voice = evaluate(fs.readFileSync("src/hooks/useVoiceInput.ts", "utf8"), {
    require: (name) => {
      if (name === "react")
        return {
          useCallback: (f) => f,
          useMemo: (f) => f(),
          useRef: (value) => ({ current: value }),
          useEffect: () => {},
          useState: (value) => {
            const index = stateIndex++;
            return [
              value,
              (next) => {
                if (index === 2) transcript = next;
              },
            ];
          },
        };
      if (name.endsWith("dataMaintenance")) return { getDataGeneration: () => 0, isDataGenerationCurrent: () => true };
      if (name === "expo-speech-recognition")
        return {
          useSpeechRecognitionEvent: (name, fn) => (events[name] = fn),
          ExpoSpeechRecognitionModule: { start: () => starts++, stop: () => {} },
        };
      if (name.endsWith("voiceExtraction")) return { extractShoppingItems: async (text) => [{ serviceName: text }] };
      if (name.endsWith("shoppingText")) return { getQuantityVocabulary: () => [] };
      if (name.endsWith("permissions")) return { requestSpeechPermission: async () => ({ granted: true }) };
      throw Error(name);
    },
    setTimeout: (fn, delay) => {
      timers.set(++id, { fn, due: now + delay });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
  }).useVoiceInput((_items, text) => delivered.push(text), { silenceMs: 3000, endGraceMs: 3000 });
  return {
    voice,
    events,
    delivered,
    getTranscript: () => transcript,
    starts: () => starts,
    result: (text, isFinal = false) => events.result({ results: [{ transcript: text }], isFinal }),
    advance: async (ms) => {
      const end = now + ms;
      for (;;) {
        const next = [...timers].filter(([, v]) => v.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
        if (!next) break;
        now = next[1].due;
        timers.delete(next[0]);
        next[1].fn();
        await tick();
      }
      now = end;
      await tick();
    },
  };
}
test("final segments survive later interim results and natural pauses", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("milk", true);
  await f.advance(1000);
  await f.result("su");
  assert.equal(f.getTranscript(), "milk su");
  await f.result("sugar", true);
  assert.equal(f.getTranscript(), "milk sugar");
  await f.advance(2999);
  assert.deepEqual(f.delivered, []);
  await f.advance(1);
  assert.deepEqual(f.delivered, ["milk sugar"]);
});
test("resumed speech cancels the old finish deadline even before text changes", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("milk", true);
  await f.advance(2500);
  f.events.speechstart();
  await f.advance(1000);
  assert.deepEqual(f.delivered, []);
  await f.result("sugar", true);
  await f.advance(3000);
  assert.deepEqual(f.delivered, ["milk sugar"]);
});
test("native silence restarts preserve accumulated text without extending the pause indefinitely", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("milk", true);
  await f.advance(1000);
  f.events.error({ error: "no-speech" });
  f.events.end();
  await f.advance(1000);
  f.events.error({ error: "speech-timeout" });
  f.events.end();
  await f.advance(1000);
  assert.deepEqual(f.delivered, ["milk"]);
  // With pending text the silence finish owns the session, so the microphone
  // does not restart mid-pause; it may restart only when no text is pending.
  assert.ok(f.starts() <= 1, `expected at most one start, got ${f.starts()}`);
});
test("native end preserves an unfinished segment before the next utterance", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("milk");
  f.events.end();
  await f.advance(250);
  await f.result("sugar", true);
  await f.advance(3000);
  assert.deepEqual(f.delivered, ["milk sugar"]);
});
test("a repeated word in a different utterance is not silently removed", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("milk", true);
  await f.result("milk", true);
  await f.advance(3000);
  assert.deepEqual(f.delivered, ["milk milk"]);
});
test("cancel during a pause neither submits nor restarts recognition", async () => {
  const f = fixture();
  await f.voice.start();
  await f.result("milk", true);
  f.events.end();
  f.voice.stop();
  await f.advance(20000);
  assert.deepEqual(f.delivered, []);
  assert.equal(f.starts(), 1);
});
