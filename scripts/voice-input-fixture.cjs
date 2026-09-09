const fs = require("node:fs");
const { evaluate, tick } = require("./test-support.cjs");

/**
 * Drives the real useVoiceInput hook with simulated speech events and a fake
 * timer wheel. Shared by the dictation resume/pause regressions.
 */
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
                if (index === 2) transcript = typeof next === "function" ? next(transcript) : next;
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
    },
  };
}

module.exports = { fixture };
