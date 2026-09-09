type LocalizedQuantityUnit = {
  aliases: readonly string[];
  dualAliases?: readonly string[];
  en: string;
  enPlural?: string;
  ar: string;
};

type ParsedQuantity = {
  amount: number;
  unit: LocalizedQuantityUnit;
};

const LOCALIZED_QUANTITY_UNITS: readonly LocalizedQuantityUnit[] = [
  {
    aliases: ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms", "كجم", "كج", "كيلو", "كيلوجرام"],
    dualAliases: ["كيلوين", "كيلوجرامين"],
    en: "KG",
    ar: "كيلو",
  },
  { aliases: ["g", "gram", "grams", "جرام", "جرامات", "جم"], dualAliases: ["جرامين"], en: "g", ar: "جرام" },
  {
    aliases: ["m", "meter", "meters", "metre", "metres", "متر", "مترات"],
    dualAliases: ["مترين"],
    en: "m",
    ar: "متر",
  },
  {
    aliases: ["l", "liter", "liters", "litre", "litres", "لتر", "لترات"],
    dualAliases: ["لترين"],
    en: "L",
    ar: "لتر",
  },
  { aliases: ["bag", "bags", "كيس", "اكياس", "أكياس"], dualAliases: ["كيسين"], en: "bag", enPlural: "bags", ar: "كيس" },
  { aliases: ["pack", "packs", "packet", "packets", "باك", "باكت", "باكات"], en: "pack", enPlural: "packs", ar: "باك" },
  { aliases: ["box", "boxes", "علبة", "علب"], dualAliases: ["علبتين"], en: "box", enPlural: "boxes", ar: "علبة" },
  { aliases: ["bottle", "bottles", "زجاجة", "زجاجات"], dualAliases: ["زجاجتين"], en: "bottle", enPlural: "bottles", ar: "زجاجة" },
  { aliases: ["piece", "pieces", "pcs", "قطعة", "قطع"], dualAliases: ["قطعتين"], en: "piece", enPlural: "pieces", ar: "قطعة" },
  {
    aliases: ["plate", "plates", "dish", "dishes", "طبق", "أطباق", "اطباق"],
    dualAliases: ["طبقين", "أطباقين"],
    en: "plate",
    enPlural: "plates",
    ar: "طبق",
  },
  {
    aliases: ["carton", "cartons", "كرتونة", "كرتونتين", "كرتونات", "كراتين"],
    dualAliases: ["كرتونتين"],
    en: "carton",
    enPlural: "cartons",
    ar: "كرتونة",
  },
];

const NUMBER_WORD_VALUES: readonly (readonly [string, number])[] = [
  ["واحد", 1],
  ["واحدة", 1],
  ["one", 1],
  ["اثنان", 2],
  ["اثنين", 2],
  ["اثنتان", 2],
  ["اثنتين", 2],
  ["اتنين", 2],
  ["اثنا", 2],
  ["اثنتا", 2],
  ["تنين", 2],
  ["two", 2],
  ["ثلاثة", 3],
  ["ثلاثه", 3],
  ["ثلاث", 3],
  ["تلاتة", 3],
  ["تلاته", 3],
  ["تلات", 3],
  ["three", 3],
  ["اربعة", 4],
  ["اربعه", 4],
  ["أربعة", 4],
  ["أربع", 4],
  ["four", 4],
  ["خمسة", 5],
  ["خمسه", 5],
  ["خمس", 5],
  ["five", 5],
  ["ستة", 6],
  ["سته", 6],
  ["ست", 6],
  ["six", 6],
  ["سبعة", 7],
  ["سبعه", 7],
  ["سبع", 7],
  ["seven", 7],
  ["ثمانية", 8],
  ["ثمانيه", 8],
  ["ثماني", 8],
  ["ثمان", 8],
  ["تمانية", 8],
  ["تمانيه", 8],
  ["تماني", 8],
  ["eight", 8],
  ["تسعة", 9],
  ["تسعه", 9],
  ["تسع", 9],
  ["nine", 9],
  ["عشرة", 10],
  ["عشره", 10],
  ["ten", 10],
  ["eleven", 11],
  ["twelve", 12],
  ["thirteen", 13],
  ["fourteen", 14],
  ["fifteen", 15],
  ["sixteen", 16],
  ["seventeen", 17],
  ["eighteen", 18],
  ["nineteen", 19],
  ["twenty", 20],
  ["dozen", 12],
];

const NUMBER_WORDS = new Map(NUMBER_WORD_VALUES.map(([word, value]) => [normalizeToken(word), value]));
const FRACTION_WORDS: Record<string, number> = {
  نص: 0.5,
  نصف: 0.5,
  نصه: 0.5,
  نصفه: 0.5,
  half: 0.5,
  ربع: 0.25,
  quarter: 0.25,
  ثلث: 1 / 3,
};
const VOICE_INTENT_PREFIX =
  /^(?:(?:عايز|عايزة|محتاج|محتاجة|ضيف|ضيفي|اشتري|هات|هاتي|فكرني|ذكرني|i need|need|add|buy|get|remind me to)\s+)+/iu;

export function formatShoppingItemName(value: string) {
  const clean = value.trim().replace(/\s+/g, " ");
  if (!clean) return "";
  return clean.replace(/[A-Za-z][A-Za-z'’-]*/g, (word) => {
    if (word.length <= 3 && word === word.toUpperCase()) return word;
    return word.charAt(0).toUpperCase() + word.slice(1).toLocaleLowerCase();
  });
}

export function cleanShoppingQuantity(value?: string) {
  const clean = normalizeQuantityText(value);
  if (!clean || /^(?:null|undefined|none|n\/a|-)$/i.test(clean)) return undefined;
  const parsed = parseQuantityExpression(clean) ?? parseBareNumberQuantity(clean);
  return parsed ? formatParsedQuantity(parsed) : clean;
}

/** Keeps quantity units aligned with the active interface language. */
export function localizeShoppingQuantity(value: string | undefined, language: string) {
  const clean = cleanShoppingQuantity(value);
  if (!clean) return "";
  const parsed = parseQuantityExpression(clean) ?? parseBareNumberQuantity(clean);
  return parsed ? formatParsedQuantity(parsed, language) : clean;
}

export function splitShoppingQuantity(value: string) {
  const clean = normalizeQuantityText(value).replace(VOICE_INTENT_PREFIX, "").trim();
  if (!clean) return { name: "", quantity: undefined as string | undefined };
  if (parseQuantityExpression(clean) ?? parseBareNumberQuantity(clean)) {
    return { name: formatShoppingItemName(clean), quantity: undefined as string | undefined };
  }
  const tokens = tokenizeQuantity(clean);
  if (tokens.length < 2) return { name: formatShoppingItemName(clean), quantity: undefined as string | undefined };

  // Try the longest quantity prefix first: اتنين كيلو ونص سكر. A bare spoken
  // number ("ثلاثه دقيق") also counts as a quantity prefix.
  for (let end = tokens.length - 1; end >= 1; end -= 1) {
    const parsed = parseQuantityExpression(tokens.slice(0, end).join(" ")) ?? parseBareNumberQuantity(tokens.slice(0, end).join(" "));
    const name = cleanQuantityName(tokens.slice(end).join(" "));
    if (parsed && name) return { name: formatShoppingItemName(name), quantity: formatParsedQuantity(parsed) };
  }
  // Then try a quantity suffix: سكر اتنين كيلو ونص.
  for (let start = 1; start < tokens.length; start += 1) {
    const parsed = parseQuantityExpression(tokens.slice(start).join(" ")) ?? parseBareNumberQuantity(tokens.slice(start).join(" "));
    const name = cleanQuantityName(tokens.slice(0, start).join(" "));
    if (parsed && name) return { name: formatShoppingItemName(name), quantity: formatParsedQuantity(parsed) };
  }
  return { name: formatShoppingItemName(clean), quantity: undefined as string | undefined };
}

const BARE_NUMBER_UNIT: LocalizedQuantityUnit = { aliases: [], en: "", ar: "" };

/** Accepts "ثلاثه" (no unit) as the quantity 3 so voice input can store a number. */
function parseBareNumberQuantity(value: string): ParsedQuantity | undefined {
  const tokens = tokenizeQuantity(value);
  if (tokens.length === 0 || tokens.length > 2) return undefined;
  // Only spoken number words qualify; arbitrary words ("twelve", item names)
  // must never become a quantity.
  const isNumberPhrase = tokens.every((token) => {
    const normalized = normalizeToken(token);
    return (
      NUMBER_WORDS.has(normalized) || /^\d+(?:\.\d+)?$/u.test(normalized) || isConjunction(token) || parseFractionToken(token) !== undefined
    );
  });
  if (!isNumberPhrase) return undefined;
  const amount = parseAmountTokens(tokens);
  if (amount === undefined || amount <= 0) return undefined;
  return { amount, unit: BARE_NUMBER_UNIT };
}

function parseQuantityExpression(value: string): ParsedQuantity | undefined {
  const tokens = tokenizeQuantity(value);
  const unitIndex = tokens.findIndex((token) => findUnit(token));
  if (unitIndex < 0) return undefined;
  const unitInfo = findUnit(tokens[unitIndex]);
  if (!unitInfo) return undefined;
  const amount = unitIndex > 0 ? parseAmountTokens(tokens.slice(0, unitIndex)) : unitInfo.implicitAmount;
  const fraction = tokens.length > unitIndex + 1 ? parseFractionTail(tokens.slice(unitIndex + 1)) : 0;
  if (amount === undefined || fraction === undefined) return undefined;
  const total = amount + fraction;
  return Number.isFinite(total) && total > 0 ? { amount: total, unit: unitInfo.unit } : undefined;
}

function parseAmountTokens(tokens: string[]): number | undefined {
  const meaningful = tokens.filter((token) => !isConjunction(token));
  if (meaningful.length === 0) return undefined;
  if (meaningful.length >= 2) {
    const lastToken = meaningful[meaningful.length - 1];
    const last = parseFractionToken(lastToken);
    const prefix = meaningful.slice(0, -1);
    const prefixLast = prefix[prefix.length - 1];
    const hasConjunction = tokens.some(isConjunction);
    if (last !== undefined && hasConjunction && (prefixLast === "a" || prefixLast === "one")) {
      const baseTokens = prefixLast === "a" ? prefix.slice(0, -1) : prefix;
      const base = parseAmountTokens(baseTokens);
      return base === undefined ? undefined : base + last;
    }
    if (last !== undefined && !hasConjunction && prefix.length === 1 && prefixLast === "one") {
      return last;
    }
  }
  let total = 0;
  for (const token of meaningful) {
    const number = parseNumericToken(token) ?? parseFractionToken(token);
    if (number === undefined) return undefined;
    total += number;
  }
  return total;
}

function parseFractionTail(tokens: string[]) {
  const meaningful = tokens.filter((token) => !isConjunction(token));
  if (meaningful.length === 1) return parseFractionToken(meaningful[0]);
  if (meaningful.length === 2 && meaningful[0] === "a") return parseFractionToken(meaningful[1]);
  return undefined;
}

function parseNumericToken(token: string) {
  const normalized = normalizeToken(token);
  if (NUMBER_WORDS.has(normalized)) return NUMBER_WORDS.get(normalized);
  if (/^\d+(?:\.\d+)?$/u.test(normalized)) return Number(normalized);
  return undefined;
}

function parseFractionToken(token: string) {
  const normalized = normalizeToken(token);
  const word = normalized.startsWith("و") && normalized.length > 1 ? normalized.slice(1) : normalized;
  if (Object.prototype.hasOwnProperty.call(FRACTION_WORDS, word)) return FRACTION_WORDS[word];
  const fraction = /^(\d+)\/(\d+)$/u.exec(normalized);
  if (fraction) {
    const denominator = Number(fraction[2]);
    return denominator > 0 ? Number(fraction[1]) / denominator : undefined;
  }
  return undefined;
}

function findUnit(token: string) {
  const normalized = normalizeToken(token);
  for (const unit of LOCALIZED_QUANTITY_UNITS) {
    if (unit.aliases.some((alias) => normalizeToken(alias) === normalized)) return { unit, implicitAmount: 1 };
    if (unit.dualAliases?.some((alias) => normalizeToken(alias) === normalized)) return { unit, implicitAmount: 2 };
  }
  return undefined;
}

function formatParsedQuantity(parsed: ParsedQuantity, language = "en") {
  const amount = formatAmount(parsed.amount);
  if (parsed.unit === BARE_NUMBER_UNIT) return amount;
  if (language.startsWith("ar")) return `${amount} ${parsed.unit.ar}`;
  const unit = parsed.amount === 1 || !parsed.unit.enPlural ? parsed.unit.en : parsed.unit.enPlural;
  return `${amount} ${unit}`;
}

function formatAmount(value: number) {
  return String(Number(value.toFixed(4)));
}

function isConjunction(token: string) {
  const normalized = normalizeToken(token);
  return normalized === "و" || normalized === "and";
}

function cleanQuantityName(value: string) {
  return value.replace(/^\s*(?:of)\s+/iu, "").trim();
}

function tokenizeQuantity(value: string): string[] {
  return normalizeQuantityText(value)
    .replace(/([\d٠-٩.,٫٬]+)(?=[A-Za-z\u0600-\u06ff])/gu, "$1 ")
    .replace(/([A-Za-z\u0600-\u06ff])(?=[\d٠-٩])/gu, "$1 ")
    .split(" ")
    .filter(Boolean);
}

function normalizeToken(value: string): string {
  return normalizeQuantityText(value).toLocaleLowerCase();
}

function normalizeQuantityText(value?: string): string {
  if (!value) return "";
  return value
    .replace(/[ًٌٍَُِّْـ]/gu, "")
    .replace(/[إأآ]/gu, "ا")
    .replace(/ى/gu, "ي")
    .replace(/½/gu, " 1/2 ")
    .replace(/¼/gu, " 1/4 ")
    .replace(/¾/gu, " 3/4 ")
    .replace(/[٠-٩]/gu, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/gu, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٫]/gu, ".")
    .replace(/[٬]/gu, "")
    .replace(/(\d)\s*\/\s*(\d)/gu, "$1/$2")
    .replace(/(\d)\s*,\s*(\d)/gu, "$1.$2")
    .replace(/[،؛,.!?؟]$/gu, " ")
    .replace(/([\u0600-\u06ff])\s*[،؛]\s*(?=[\u0600-\u06ff])/gu, "$1 ")
    .replace(/([A-Za-z])\s*,\s*(?=[A-Za-z])/giu, "$1 ")
    .replace(/\s+/gu, " ")
    .trim();
}

const QUANTITY_VOCABULARY = Array.from(
  new Set(
    [
      ...LOCALIZED_QUANTITY_UNITS.flatMap((unit) => [...unit.aliases, ...(unit.dualAliases ?? [])]),
      ...NUMBER_WORD_VALUES.map(([word]) => word),
      ...Object.keys(FRACTION_WORDS),
      "ونص",
      "ونصف",
      "وربع",
      ["واحد", "وحدة", "فرد", "كام", "شويه"],
      "بطاطس",
      "لحمه",
      "لحمة",
      "رز",
      "دقيق",
      "سكر",
      "سكر",
      "عيش",
      "خبز",
      "لبن",
      "مياه",
      "ماء",
      "شاي",
      "سكر",
      "بصل",
      "توم",
      "بطارخ",
      "فراخ",
      "بيض",
      "زيت",
      "ملح",
      "مكرونه",
      "مكرونة",
      "شعرية",
      "عدس",
      "فول",
      "تونة",
      "مربي",
      "جبنة",
      "جبن",
      "زبادي",
      "خيار",
      "طماطم",
      "مغلفة",
    ].flat()
  )
);

/** Bias lists for speech recognition: the words users speak as quantities. */
export function getQuantityVocabulary() {
  return QUANTITY_VOCABULARY;
}

export type DictationPreviewLine = {
  quantity: string | undefined;
  name: string;
};

const DICTATION_ITEM_SPLIT = /\s*(?:،|؛|,|\band\b|\bthen\b)\s*/u;

function formatQuantityOnly(value: string): string | undefined {
  const parsed = parseQuantityExpression(value) ?? parseBareNumberQuantity(value);
  return parsed ? formatParsedQuantity(parsed) : undefined;
}

/**
 * Pauses between items arrive without conjunctions or commas. When the tail
 * of a segment is a complete quantity and the next token is a new item name,
 * split there: "لحمه 2 كيلو نص بطاطس 20 كيلو" -> ["لحمه 2 كيلو نص", "بطاطس 20 كيلو"].
 */
function splitOnQuantityBoundary(part: string): string[] {
  const tokens = tokenizeQuantity(part);
  for (let index = 0; index < tokens.length - 1; index += 1) {
    if (parseNumericToken(tokens[index]) === undefined) continue;
    // The quantity extends from the number through its unit and any trailing
    // fraction words ("2 كيلو نص"). The next item name starts after that.
    let end = index + 1;
    if (end < tokens.length && findUnit(tokens[end])) {
      end += 1;
      while (end < tokens.length && isFractionToken(tokens[end])) end += 1;
      // English order: quantity then item ("2.5 kg sugar 3 bags rice"). A new
      // quantity starting right after a name token ends the current item.
      for (let cursor = end; cursor < tokens.length - 1; cursor += 1) {
        if (parseNumericToken(tokens[cursor]) === undefined) continue;
        const quantityTokens = tokens.slice(cursor);
        if (!quantityTokens.some((token) => findUnit(token))) break;
        return [...splitOnQuantityBoundary(tokens.slice(0, cursor).join(" ")), ...splitOnQuantityBoundary(tokens.slice(cursor).join(" "))];
      }
      const rest = tokens.slice(end);
      if (rest.length > 0) {
        return [tokens.slice(0, end).join(" "), ...splitOnQuantityBoundary(rest.join(" "))];
      }
      return [part];
    }
  }
  return [part];
}

const isFractionToken = (token: string) => parseFractionToken(token) !== undefined;

const isFractionSegment = (part: string) => {
  const bare = normalizeToken(part);
  // A segment that STARTS with a fraction word (with or without the glued
  // conjunction و) continues the previous quantity: "ونص سكر" follows "اتنين كيلو".
  const firstWord = bare.split(" ")[0] ?? "";
  return (
    Object.keys(FRACTION_WORDS).some((word) => {
      const normalized = normalizeToken(word);
      return firstWord === normalized || firstWord === `و${normalized}`;
    }) ||
    /^و?نص(?:ف)?(?:\s|$)/u.test(bare) ||
    /^و?ربع(?:\s|$)/u.test(bare)
  );
};

/**
 * Splits a live dictation transcript into one preview line per spoken item.
 * Arabic puts the item first and its quantity after ("سكر اتنين كيلو ونص");
 * English usually leads with the quantity ("2.5 kg sugar"). Conjunction و
 * glues to the next word and commas are optional, so segmentation merges
 * fraction segments into their predecessor and pairs quantity-only segments
 * with the neighboring item name.
 */
export function formatDictationPreview(transcript: string): DictationPreviewLine[] {
  const clean = normalizeQuantityText(transcript).replace(VOICE_INTENT_PREFIX, "").trim();
  if (!clean) return [];

  const segments = clean
    .split(DICTATION_ITEM_SPLIT)
    .flatMap((part) => part.split(/\s+و(?=[\u0600-\u06ff])/u))
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap(splitOnQuantityBoundary)
    .reduce<string[]>((acc, part) => {
      if (isFractionSegment(part) && acc.length > 0) {
        acc[acc.length - 1] = `${acc[acc.length - 1]} ${part}`;
        return acc;
      }
      acc.push(part);
      return acc;
    }, []);

  const parsed = segments.map((segment) => {
    const split = splitShoppingQuantity(segment);
    if (split.quantity) {
      return { quantity: split.quantity, name: split.name, isNameOnly: false };
    }
    const quantityOnly = formatQuantityOnly(segment);
    return { quantity: quantityOnly, name: quantityOnly ? "" : split.name, isNameOnly: !quantityOnly };
  });

  // Pair a quantity-only segment with the nearest name-only segment
  // (Arabic order: item then quantity; English: quantity then item).
  const lines: DictationPreviewLine[] = [];
  for (let index = 0; index < parsed.length; index += 1) {
    const entry = parsed[index];
    if (entry.isNameOnly) {
      lines.push({ quantity: undefined, name: entry.name });
      continue;
    }
    if (entry.name) {
      lines.push({ quantity: entry.quantity, name: entry.name });
      continue;
    }
    // Quantity-only: attach to the next name-only segment if present,
    // otherwise to the previous line.
    const next = parsed[index + 1];
    if (next?.isNameOnly) {
      lines.push({ quantity: entry.quantity, name: next.name });
      index += 1;
      continue;
    }
    const previous = lines[lines.length - 1];
    if (previous && !previous.quantity) {
      previous.quantity = entry.quantity;
      continue;
    }
    lines.push({ quantity: entry.quantity, name: "" });
  }
  return lines.filter((line) => line.name.length > 0 || line.quantity);
}
