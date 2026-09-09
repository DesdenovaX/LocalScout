const QUANTITY_UNITS = [
  "kg",
  "kgs",
  "kilo",
  "kilos",
  "kilogram",
  "kilograms",
  "g",
  "gram",
  "grams",
  "m",
  "meter",
  "meters",
  "metre",
  "metres",
  "bag",
  "bags",
  "pack",
  "packs",
  "packet",
  "packets",
  "box",
  "boxes",
  "bottle",
  "bottles",
  "piece",
  "pieces",
  "pcs",
  "كجم",
  "كج",
  "كيلو",
  "جرام",
  "جم",
  "متر",
  "مترات",
  "مترين",
  "كيس",
  "اكياس",
  "أكياس",
  "علبة",
  "علب",
  "باك",
  "باكت",
  "زجاجة",
  "زجاجات",
  "قطعة",
  "قطع",
];

type LocalizedQuantityUnit = {
  aliases: readonly string[];
  en: string;
  enPlural?: string;
  ar: string;
};

const LOCALIZED_QUANTITY_UNITS: readonly LocalizedQuantityUnit[] = [
  { aliases: ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms", "كجم", "كج", "كيلو"], en: "KG", ar: "كيلو" },
  { aliases: ["g", "gram", "grams", "جرام", "جم"], en: "g", ar: "جرام" },
  { aliases: ["m", "meter", "meters", "metre", "metres", "متر", "مترات", "مترين"], en: "m", ar: "متر" },
  { aliases: ["bag", "bags", "كيس", "اكياس", "أكياس"], en: "bag", enPlural: "bags", ar: "كيس" },
  { aliases: ["pack", "packs", "packet", "packets", "باك", "باكت"], en: "pack", enPlural: "packs", ar: "باك" },
  { aliases: ["box", "boxes", "علبة", "علب"], en: "box", enPlural: "boxes", ar: "علبة" },
  { aliases: ["bottle", "bottles", "زجاجة", "زجاجات"], en: "bottle", enPlural: "bottles", ar: "زجاجة" },
  { aliases: ["piece", "pieces", "pcs", "قطعة", "قطع"], en: "piece", enPlural: "pieces", ar: "قطعة" },
];

const ARABIC_NUMBER_WORDS: Record<string, string> = {
  "\u0648\u0627\u062d\u062f": "1",
  "\u0648\u0627\u062d\u062f\u0629": "1",
  "\u0627\u062a\u0646\u064a\u0646": "2",
  "\u0627\u062b\u0646\u064a\u0646": "2",
  "\u0625\u062b\u0646\u064a\u0646": "2",
  "\u062b\u0646\u064a\u0646": "2",
  "\u062a\u0646\u064a\u0646": "2",
  "\u062a\u0644\u0627\u062a\u0629": "3",
  "\u062b\u0644\u0627\u062b": "3",
  "\u062b\u0644\u0627\u062b\u0629": "3",
  "\u0627\u0631\u0628\u0639\u0629": "4",
  "\u0623\u0631\u0628\u0639\u0629": "4",
  "\u062e\u0645\u0633\u0629": "5",
  "\u0633\u062a\u0629": "6",
  "\u0633\u0628\u0639\u0629": "7",
  "\u062a\u0645\u0627\u0646\u064a\u0629": "8",
  "\u062b\u0645\u0627\u0646\u064a\u0629": "8",
  "\u062a\u0633\u0639\u0629": "9",
  "\u0639\u0634\u0631\u0629": "10",
};

const ARABIC_NUMBER_WORD_PATTERN = Object.keys(ARABIC_NUMBER_WORDS).map(escapeRegExp).join("|");
const NUMBER_PATTERN = `\\d+(?:[.,]\\d+)?|[\\u0660-\\u0669]+(?:[.,][\\u0660-\\u0669]+)?|[\\u06f0-\\u06f9]+(?:[.,][\\u06f0-\\u06f9]+)?|(?:${ARABIC_NUMBER_WORD_PATTERN})`;
const QUANTITY_PATTERN = `(?:${QUANTITY_UNITS.map(escapeRegExp).join("|")})`;

export function formatShoppingItemName(value: string) {
  const clean = value.trim().replace(/\s+/g, " ");
  if (!clean) {
    return "";
  }

  return clean.replace(/[A-Za-z][A-Za-z'’-]*/g, (word) => {
    if (word.length <= 3 && word === word.toUpperCase()) {
      return word;
    }
    return word.charAt(0).toUpperCase() + word.slice(1).toLocaleLowerCase();
  });
}

export function cleanShoppingQuantity(value?: string) {
  const clean = normalizeQuantityNumber(normalizeArabicQuantityPhrase(value?.trim().replace(/\s+/g, " ")));
  return clean && !/^(?:null|undefined|none|n\/a|-)$/i.test(clean) ? clean : undefined;
}

/** Keeps quantity units aligned with the active interface language. */
export function localizeShoppingQuantity(value: string | undefined, language: string) {
  const clean = cleanShoppingQuantity(value);
  if (!clean) {
    return "";
  }

  const match = /^(\d+(?:[.,]\d+)?)\s*(.+)$/u.exec(clean);
  if (!match) {
    return clean;
  }

  const amount = match[1];
  const rawUnit = match[2].trim().toLocaleLowerCase();
  const unit = LOCALIZED_QUANTITY_UNITS.find((candidate) => candidate.aliases.some((alias) => alias.toLocaleLowerCase() === rawUnit));
  if (!unit) {
    return clean;
  }

  if (language.startsWith("ar")) {
    return `${amount} ${unit.ar}`;
  }

  const numericAmount = Number(amount.replace(",", "."));
  const englishUnit = numericAmount === 1 || !unit.enPlural ? unit.en : unit.enPlural;
  return `${amount} ${englishUnit}`;
}

export function splitShoppingQuantity(value: string) {
  const clean = value.trim().replace(/\s+/g, " ");
  if (!clean) {
    return { name: "", quantity: undefined as string | undefined };
  }

  const leading = new RegExp(`^((?:${NUMBER_PATTERN})\\s*${QUANTITY_PATTERN})\\s+(?:of\\s+)?(.+)$`, "iu").exec(clean);
  if (leading?.[1] && leading[2]) {
    return {
      name: formatShoppingItemName(leading[2]),
      quantity: cleanShoppingQuantity(leading[1]),
    };
  }

  const trailing = new RegExp(`^(.+?)\\s+((?:${NUMBER_PATTERN})\\s*${QUANTITY_PATTERN})$`, "iu").exec(clean);
  if (trailing?.[1] && trailing[2]) {
    return {
      name: formatShoppingItemName(trailing[1]),
      quantity: cleanShoppingQuantity(trailing[2]),
    };
  }

  return { name: formatShoppingItemName(clean), quantity: undefined as string | undefined };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeArabicQuantityPhrase(value?: string) {
  if (!value) {
    return value;
  }
  const normalized = value
    .replace(/[ًٌٍَُِّْـ]/g, "")
    .replace(/[إأآ]/g, "ا")
    .replace(/\s+/g, " ")
    .trim();
  if (/^(?:ثلاث|ثلاثه|ثلاثة)\s+اكياس$/u.test(normalized)) {
    return "3 bags";
  }
  if (/^كيلو\s+ونص(?:ف)?$/u.test(normalized)) {
    return "1.5 kg";
  }
  return normalized;
}

function normalizeQuantityNumber(value?: string) {
  if (!value) {
    return value;
  }
  return value
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(new RegExp(`^(${ARABIC_NUMBER_WORD_PATTERN})(?=\\s|$)`, "iu"), (word) => ARABIC_NUMBER_WORDS[word] ?? word);
}
