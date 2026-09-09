const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-12: voice extraction results are invalidated across sessions and cancellation", () => {
  const source = read("src/hooks/useVoiceInput.ts");
  const fn = source.slice(source.indexOf("const finishTranscript = useCallback("), source.indexOf("const scheduleFinish = useCallback("));

  // After the AI extraction await, delivery must be gated on the session
  // still being active — a stop()/new-recording during extraction must not
  // deliver stale items.
  const extractIdx = fn.indexOf("await extractShoppingItems(clean)");
  const afterExtract = fn.slice(extractIdx);
  assert.match(afterExtract, /isCurrent\(\)/, "post-extraction delivery must re-check session validity");

  // stop()/cancel must invalidate the in-flight extraction, not only the
  // native recording.
  const stopStart = source.indexOf("const stop = useCallback(");
  const stopFn = source.slice(stopStart, source.indexOf("}, [", stopStart) + 3);
  assert.match(stopFn, /activeVoiceSessionId = undefined/, "stop must clear the active session so pending extraction is invalidated");
});

test("CR-12: shopping save handler guards concurrent saves and captures the target list", () => {
  const source = read("src/screens/ShoppingListScreen.tsx");
  const saveStart = source.indexOf("const saveDrafts = useCallback(");
  const voiceStart = source.indexOf("const handleVoiceResult = useCallback(");
  const saveFn = source.slice(saveStart, voiceStart);
  assert.ok(saveStart !== -1 && voiceStart > saveStart, "saveDrafts precedes handleVoiceResult");

  // Repeated taps during translation must not create duplicate items.
  assert.match(saveFn, /saveDraftsInFlight/, "save handler must have an in-flight guard");
  // The target list must be captured before awaits so a list switch cannot
  // redirect a pending multi-item save.
  assert.match(saveFn, /activeListId/, "save handler must capture the target list id before writing");
  assert.match(saveFn, /getState\(\)\.activeListId !== activeListId/, "save must abort if the active list changed before writing");
});
