import type { ShoppingPriority } from "../types/shoppingItem";

const URGENCY_WORDS =
  "high\\s+priority|top\\s+priority|very\\s+important|important|urgently|urgent|ASAP|as\\s+soon\\s+as\\s+possible|immediately|right\\s+away|critical|essential|necessary|emergency|must[ -]have|أولوية\\s+(?:عالية|قصوى)|اولوية\\s+(?:عالية|قصوى)|بأسرع\\s+وقت|باسرع\\s+وقت|في\\s+أقرب\\s+وقت|في\\s+اقرب\\s+وقت|في\\s+أسرع\\s+وقت|في\\s+اسرع\\s+وقت|ضروري[ةه]?(?:\\s+جدا)?|ضرورى|مهم[ةه]?(?:\\s+جدا)?|عاجل[ةها]?|مستعجل[ةه]?|بسرعة|فورا";
const WORD_BOUNDARY = "[\\s,،.;:!?؟'\"()\\-]";
const NEGATED_URGENCY = new RegExp(
  `(^|${WORD_BOUNDARY})(?:not|not\\s+very|not\\s+that|isn't|isnt|is\\s+not|مش|مو|غير|ليس|ليست)\\s+(?:${URGENCY_WORDS})(?=$|${WORD_BOUNDARY})`,
  "giu"
);
const URGENCY = new RegExp(`(^|${WORD_BOUNDARY})(?:${URGENCY_WORDS})(?=$|${WORD_BOUNDARY})`, "giu");

/** Treat urgency as item metadata, preserving quantities and the item's script. */
export function parseVoicePriority(value: string): { text: string; priority: ShoppingPriority; negated: boolean } {
  let text = value.normalize("NFKC").replace(/[\u064b-\u065f\u0670\u0640]/g, "");
  let negated = false;
  text = text.replace(NEGATED_URGENCY, (_match, boundary: string) => {
    negated = true;
    return boundary;
  });
  let priority: ShoppingPriority = "normal";
  text = text.replace(URGENCY, (_match, boundary: string) => {
    priority = "high";
    return boundary;
  });
  return { text: text.replace(/\s+/g, " ").replace(/^[\s,،.;:!?؟'"()\-]+|[\s,،.;:!?؟'"()\-]+$/g, "").trim(), priority, negated };
}
