import { getDataGeneration, isDataGenerationCurrent } from "./dataMaintenance";
import { generateAiContent } from "./aiClient";
import { hasAiApiKey } from "./aiSettings";
import { readAppJsonSync, writeAppJsonSync } from "./appDatabase";
import { readJson } from "./storage";
import { formatCustomTerm, normalizeTermForMatch } from "./termFormatting";

type TranslationPair = { en: string; ar: string };

const SHOPPING_ITEM_TRANSLATIONS_KEY = "shopping_item_translations";

const ITEM_GROUPS = [
  {
    en: "Meat",
    ar: "لحمة",
    aliases: ["meat", "beef", "veal", "lamb", "mutton", "minced meat", "لحمة", "لحمه", "لحم", "لحوم", "مفروم"],
  },
  {
    en: "Chicken",
    ar: "فراخ",
    aliases: ["chicken", "poultry", "broiler", "فراخ", "دجاج", "دواجن", "فرخة"],
  },
  {
    en: "Fish",
    ar: "سمك",
    aliases: ["fish", "seafood", "shrimp", "salmon", "سمك", "اسماك", "أسماك", "جمبري"],
  },
  {
    en: "Tomato",
    ar: "طماطم",
    aliases: ["tomato", "tomatoes", "طماطم", "طماطماية", "بندورة"],
  },
  {
    en: "Medicine",
    ar: "دواء",
    aliases: ["medicine", "medication", "drug", "دواء", "ادوية", "أدوية", "علاج"],
  },
  {
    en: "Electricity Cable",
    ar: "كابل كهرباء",
    aliases: ["electricity cable", "electrical cable", "cable", "wire", "wires", "كابل", "كابلات", "سلك", "أسلاك", "اسلاك"],
  },
  {
    en: "Flour",
    ar: "دقيق",
    aliases: ["flour", "دقيق"],
  },
  {
    en: "Sugar",
    ar: "سكر",
    aliases: ["sugar", "سكر"],
  },
  {
    en: "Rice",
    ar: "أرز",
    aliases: ["rice", "أرز", "ارز"],
  },
] as const;

const itemTranslations = readAppJsonSync<Record<string, TranslationPair>>(
  SHOPPING_ITEM_TRANSLATIONS_KEY,
  {},
  readJson<Record<string, TranslationPair>>(SHOPPING_ITEM_TRANSLATIONS_KEY, {})
);

function normalize(value: string) {
  return normalizeTermForMatch(value);
}

function hasArabic(value: string) {
  return /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/.test(value);
}

function findItemGroup(value: string) {
  const normalized = normalize(value);
  return ITEM_GROUPS.find((group) => group.aliases.some((alias) => normalize(alias) === normalized));
}

/**
 * Reload the cached shopping-item translations from the durable store after a
 * restore replaces app_json (audit LS-06).
 */
export function reloadShoppingItemTranslationCache() {
  const reloaded = readAppJsonSync<Record<string, TranslationPair>>(
    SHOPPING_ITEM_TRANSLATIONS_KEY,
    {},
    readJson<Record<string, TranslationPair>>(SHOPPING_ITEM_TRANSLATIONS_KEY, {})
  );
  for (const key of Object.keys(itemTranslations)) {
    delete itemTranslations[key];
  }
  Object.assign(itemTranslations, reloaded);
}

export function getShoppingItemTranslationPair(value: string) {
  const normalized = normalize(value);
  const dynamic = itemTranslations[normalized];
  const group = findItemGroup(value);
  return {
    en: dynamic?.en ?? group?.en,
    ar: dynamic?.ar ?? group?.ar,
  };
}

export function saveShoppingItemTranslationPair(term: string, pair: TranslationPair) {
  const normalized = normalize(term);
  const en = pair.en.trim();
  const ar = pair.ar.trim();
  if (!normalized || !en || !ar) {
    return false;
  }
  itemTranslations[normalized] = { en, ar };
  writeAppJsonSync(SHOPPING_ITEM_TRANSLATIONS_KEY, itemTranslations);
  return true;
}

export function getShoppingItemBilingualParts(value: string) {
  const clean = formatCustomTerm(value);
  const pair = getShoppingItemTranslationPair(clean);
  return {
    english: pair.en ?? (hasArabic(clean) ? "" : clean),
    arabic: pair.ar ?? (hasArabic(clean) ? clean : ""),
  };
}

export async function translateShoppingItemAndCache(term: string): Promise<TranslationPair | undefined> {
  const generation = getDataGeneration();
  if (!isDataGenerationCurrent(generation)) return undefined;
  const clean = formatCustomTerm(term);
  const normalized = normalize(clean);
  if (!normalized) {
    return undefined;
  }
  if (itemTranslations[normalized]) {
    return itemTranslations[normalized];
  }

  const existing = getShoppingItemTranslationPair(clean);
  if (existing.en && existing.ar) {
    return { en: existing.en, ar: existing.ar };
  }

  if (!(await hasAiApiKey())) {
    return undefined;
  }

  try {
    const text = await generateAiContent({
      contents: `Translate this shopping-list item name into both English and Arabic: "${clean}". Keep it as the product or item itself, not the shop type that sells it. For example, meat is "Meat" and "لحمة", not "Butcher" or "جزارة". Return only JSON with keys "en" and "ar".`,
      config: {
        responseMimeType: "application/json",
      },
    });

    if (!text) {
      return;
    }
    const parsed = JSON.parse(text) as TranslationPair;
    const en = parsed.en?.trim();
    const ar = parsed.ar?.trim();
    if (!en || !ar) {
      return undefined;
    }
    if (!isDataGenerationCurrent(generation)) return undefined;
    const pair = { en, ar };
    itemTranslations[normalized] = pair;
    writeAppJsonSync(SHOPPING_ITEM_TRANSLATIONS_KEY, itemTranslations);
    return pair;
  } catch {
    // Item translations are a display enhancement; the saved list item stays usable without them.
  }
  return undefined;
}
