const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-11: late OCR results cannot contaminate another draft", () => {
  const source = read("src/screens/AddPlaceScreen.tsx");
  const fn = source.slice(
    source.indexOf("const readPhotoDetails = async (uri: string) => {"),
    source.indexOf("// Default `id` is only generated")
  );

  // A draft-generation token must gate delivery: only the generation that
  // started the OCR may consume its result.
  assert.match(
    fn,
    /draftGeneration|photoGeneration/,
    "OCR delivery must be gated on a draft generation token"
  );
  const extractIdx = fn.indexOf("await extractPlaceDetailsFromPhoto");
  const afterExtract = fn.slice(extractIdx);
  assert.match(
    afterExtract,
    /generation === |isSameGeneration|draftGeneration\.current ===/,
    "generation must be rechecked after the extraction await"
  );

  // Cancel/reset paths must invalidate in-flight OCR: the form-reset flow
  // must bump the generation.
  const resetIdx = source.indexOf("const resetForm");
  const resetFn = source.slice(resetIdx, resetIdx + 700);
  assert.match(
    resetFn,
    /draftGeneration|bumpDraftGeneration|generation\+\+|Generation.current += 1/,
    "resetForm must invalidate in-flight OCR via the generation token"
  );
});
