const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripTypeScriptTypes } = require("node:module");

const root = process.cwd();
const pipelineSource = fs.readFileSync(path.join(root, "src/services/shoppingItemPipeline.ts"), "utf8");
const textSource = fs.readFileSync(path.join(root, "src/services/shoppingText.ts"), "utf8");
const prioritySource = fs.readFileSync(path.join(root, "src/services/shoppingPriority.ts"), "utf8");

async function loadPipeline() {
  const text = stripTypeScriptTypes(textSource, { mode: "transform" });
  const textModule = await import(`data:text/javascript;base64,${Buffer.from(text).toString("base64")}`);
  const pipeline = pipelineSource.replace(
    'import { cleanShoppingQuantity, formatShoppingItemName, localizeShoppingQuantity, splitShoppingQuantity } from "./shoppingText";',
    ""
  ).replace('import { parseVoicePriority } from "./shoppingPriority";', "");
  const transformed = `${text}\n${stripTypeScriptTypes(prioritySource, { mode: "transform" })}\n${stripTypeScriptTypes(pipeline, { mode: "transform" })}`;
  const url = `data:text/javascript;base64,${Buffer.from(transformed).toString("base64")}`;
  const module = await import(url);
  return { ...textModule, ...module };
}

test("voice draft saves a canonical quantity and reload preserves it", async () => {
  const { normalizeVoiceShoppingDraft, normalizeShoppingItemFields } = await loadPipeline();
  const voiceDraft = normalizeVoiceShoppingDraft({ serviceName: "تلاتة كيلو ونص سكر" });
  assert.deepEqual(voiceDraft, { serviceName: "سكر", quantity: "3.5 KG", linkedKeyword: undefined, priority: "normal" });

  const stored = {
    ...normalizeShoppingItemFields(voiceDraft.serviceName, voiceDraft.quantity),
    isLinked: false,
  };
  const serialized = JSON.stringify(stored);
  const reloaded = JSON.parse(serialized);
  const migrated = normalizeShoppingItemFields(reloaded.serviceName, reloaded.quantity);
  assert.deepEqual(migrated, { serviceName: "سكر", quantity: "3.5 KG" });
});

test("voice draft with a standalone English fraction saves the fractional amount", async () => {
  const { normalizeVoiceShoppingDraft } = await loadPipeline();
  assert.deepEqual(normalizeVoiceShoppingDraft({ serviceName: "one half kg rice" }), {
    serviceName: "Rice",
    quantity: "0.5 KG",
    linkedKeyword: undefined,
    priority: "normal",
  });
});
