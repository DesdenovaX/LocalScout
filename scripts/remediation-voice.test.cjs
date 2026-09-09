const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluate, deferred, tick } = require("./test-support.cjs");
function fixture({ callback, permission } = {}) {
  const events = {},
    timers = new Map(),
    extraction = deferred(),
    delivered = [];
  let timerId = 0,
    epoch = 0,
    starts = 0;
  const react = {
    useCallback: (f) => f,
    useMemo: (f) => f(),
    useRef: (v) => ({ current: v }),
    useState: (v) => [v, () => {}],
    useEffect: () => {},
  };
  const voice = evaluate(fs.readFileSync("src/hooks/useVoiceInput.ts", "utf8"), {
    require: (name) => {
      if (name === "react") return react;
      if (name.endsWith("dataMaintenance")) return { getDataGeneration: () => epoch, isDataGenerationCurrent: (v) => v === epoch };
      if (name === "expo-speech-recognition")
        return {
          ExpoSpeechRecognitionModule: {
            start() {
              starts++;
            },
            stop() {},
          },
          useSpeechRecognitionEvent: (n, f) => (events[n] = f),
        };
      if (name.endsWith("voiceExtraction")) return { extractShoppingItems: () => extraction.promise };
      if (name.endsWith("shoppingText")) return { getQuantityVocabulary: () => [] };
      if (name.endsWith("permissions")) return { requestSpeechPermission: () => permission?.promise ?? Promise.resolve({ granted: true }) };
      throw Error(name);
    },
    setTimeout: (f) => {
      timers.set(++timerId, f);
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
  }).useVoiceInput(callback ?? ((items, text) => delivered.push(text)));
  return {
    voice,
    events,
    extraction,
    delivered,
    reset: () => epoch++,
    starts: () => starts,
    finish: async () => {
      await events.result({ results: [{ transcript: "milk" }], isFinal: true });
      const timer = [...timers.values()][0];
      timer?.();
      await tick();
    },
  };
}
test("stopped voice extraction cannot deliver after another recording starts", async () => {
  const f = fixture();
  await f.voice.start();
  await f.finish();
  f.voice.stop();
  await f.voice.start();
  f.extraction.resolve([]);
  await tick();
  assert.deepEqual(f.delivered, []);
});
test("native end during extraction does not discard the result", async () => {
  const f = fixture();
  await f.voice.start();
  await f.finish();
  f.events.end();
  f.extraction.resolve([]);
  await tick();
  assert.deepEqual(f.delivered, ["milk"]);
});
test("callback failure is delivered once without a fallback duplicate", async () => {
  let calls = 0;
  const f = fixture({
    callback: async () => {
      calls++;
      throw Error("save failed");
    },
  });
  await f.voice.start();
  await f.finish();
  f.extraction.resolve([]);
  await tick();
  assert.equal(calls, 1);
});
test("data reset invalidates a recording before extraction begins", async () => {
  const f = fixture();
  await f.voice.start();
  f.reset();
  await f.finish();
  f.extraction.resolve([]);
  await tick();
  assert.deepEqual(f.delivered, []);
});
test("data reset while permission is pending prevents native recognition start", async () => {
  const permission = deferred();
  const f = fixture({ permission });
  const starting = f.voice.start();
  f.reset();
  permission.resolve({ granted: true });
  await starting;
  assert.equal(f.starts(), 0);
});
