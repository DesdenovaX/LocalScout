const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("CR-23: unsupported AI providers are not presented as ready", () => {
  const settings = read("src/services/aiSettings.ts");
  // A single provider-readiness predicate must exist and only report the
  // implemented provider (google) as ready.
  assert.match(
    settings,
    /export function isAiProviderImplemented|SUPPORTED_AI_PROVIDERS/,
    "a provider-readiness predicate must exist"
  );
  assert.match(
    settings,
    /"google"/,
    "google is an implemented provider"
  );
  const implMatch = settings.match(/export const (?:SUPPORTED_AI_PROVIDERS|IMPLEMENTED_AI_PROVIDERS)[^;]+;/);
  if (implMatch) {
    assert.doesNotMatch(
      implMatch[0],
      /nvidia|openrouter/,
      "unsupported providers must not be listed as implemented"
    );
  }

  // The settings form must not render unsupported providers as selectable
  // enabled options.
  const form = read("src/components/ui/AiSettingsForm.tsx");
  assert.match(
    form,
    /isAiProviderImplemented|SUPPORTED_AI_PROVIDERS/,
    "the form must filter provider options through the readiness predicate"
  );
});
