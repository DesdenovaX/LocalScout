const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");

const root = process.cwd();
const textSource = fs.readFileSync(path.join(root, "src/services/shoppingText.ts"), "utf8");
const hookSource = fs.readFileSync(path.join(root, "src/hooks/useVoiceInput.ts"), "utf8");

async function loadShoppingText() {
  const stripped = stripTypeScriptTypes(textSource, { mode: "transform" });
  return import(`data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`);
}

test("ta-marbuta transcribed as ha is still a recognized unit", async () => {
  const { cleanShoppingQuantity, formatDictationPreview } = await loadShoppingText();
  assert.equal(cleanShoppingQuantity("ثلاث علبه"), "3 boxes");
  assert.equal(cleanShoppingQuantity("علبتين"), "2 boxes");
  // The full phrase from the user's screenshot, with pause separators only.
  assert.deepEqual(formatDictationPreview("لحمه 10 كيلو بطاطس 5.5 كيلو ثلاث علبه صلصه ملح و 15 كيس دقيق"), [
    { quantity: "10 KG", name: "لحمه" },
    { quantity: "5.5 KG", name: "بطاطس" },
    { quantity: "3 boxes", name: "صلصه" },
    { quantity: undefined, name: "ملح" },
    { quantity: "15 bags", name: "دقيق" },
  ]);
});

test("a trailing or standalone waw does not create a dangling fragment", async () => {
  const { formatDictationPreview } = await loadShoppingText();
  assert.deepEqual(formatDictationPreview("ملح و دقيق"), [
    { quantity: undefined, name: "ملح" },
    { quantity: undefined, name: "دقيق" },
  ]);
  assert.deepEqual(formatDictationPreview("ملح و"), [{ quantity: undefined, name: "ملح" }]);
  assert.deepEqual(formatDictationPreview("و"), []);
});

test("native end with pending text restarts the mic but keeps the silence deadline", () => {
  // A native end (no-speech timeout during a pause) must resume recognition
  // so the next utterance is captured, while the silence deadline still ends
  // the session after 3 seconds.
  const endBlock = hookSource.slice(hookSource.indexOf('useSpeechRecognitionEvent("end"'), hookSource.indexOf("const start = useCallback"));
  const pendingBranchStart = endBlock.indexOf("latestTranscript.current.trim()");
  const restartAfterPending = endBlock.indexOf("restartAfterNativeEnd()", pendingBranchStart);
  const transcriptBranch = endBlock.slice(pendingBranchStart, restartAfterPending + "restartAfterNativeEnd()".length);
  assert.match(transcriptBranch, /scheduleFinish\(/, "silence deadline stays scheduled");
  assert.match(transcriptBranch, /restartAfterNativeEnd\(\)/, "recognition resumes for the next utterance");
});
