import { getDataGeneration, isDataGenerationCurrent } from "./dataMaintenance";
import { normalizeTermForMatch } from "./termFormatting";
import { generateAiContent } from "./aiClient";
import { hasAiApiKey } from "./aiSettings";
import { readAppJsonSync, writeAppJsonSync } from "./appDatabase";
import { readJson } from "./storage";

const TERM_GROUPS = [
  {
    en: "Chicken",
    ar: "فراخ",
    aliases: ["chicken", "poultry", "poultry shop", "broiler", "دواجن", "دجاج", "فراخ", "فراخ بلدي"],
  },
  {
    en: "Poultry",
    ar: "دواجن",
    aliases: ["poultry", "poultry shop", "chicken", "دواجن", "فراخ", "دجاج"],
  },
  {
    en: "Beauty Center for Women",
    ar: "مركز تجميل نسائي",
    aliases: ["beauty center for women", "women beauty center", "beauty salon", "salon", "تجميل نسائي", "مركز تجميل", "صالون تجميل"],
  },
  {
    en: "Home Appliances",
    ar: "أجهزة منزلية",
    aliases: [
      "home appliances",
      "appliances",
      "home devices",
      "household devices",
      "home components",
      "home equipment",
      "household appliances",
      "أجهزة منزلية",
      "أجهزة",
      "أدوات منزلية",
      "مستلزمات منزلية",
      "معدات منزلية",
    ],
  },
  {
    en: "Grocery",
    ar: "بقالة",
    aliases: ["grocery", "grocery store", "supermarket", "super market", "supermarker", "market", "بقالة", "بقال", "سوبر ماركت"],
  },
  {
    en: "Vegetable Shop",
    ar: "محل خضروات",
    aliases: ["vegetables", "vegetable shop", "vegetables and fruits", "fresh produce", "produce", "fruits", "خضار", "خضروات", "فاكهة"],
  },
  {
    en: "Butcher",
    ar: "جزارة",
    aliases: [
      "butcher",
      "butchery",
      "meat shop",
      "meat",
      "beef",
      "veal",
      "lamb",
      "mutton",
      "minced meat",
      "لحوم",
      "لحمة",
      "لحم",
      "لحمه",
      "جزار",
      "جزارة",
      "كبدة",
      "سجق",
      "مفروم",
    ],
  },
  {
    en: "Fish Shop",
    ar: "محل أسماك",
    aliases: ["fish", "fish shop", "seafood", "shrimp", "salmon", "سمك", "اسماك", "أسماك", "محل أسماك", "سي فود", "جمبري"],
  },
  {
    en: "Electronics",
    ar: "إلكترونيات",
    aliases: ["electronics", "electronic devices", "إلكترونيات", "اجهزة كهربائية", "أجهزة كهربائية"],
  },
  {
    en: "Electric Shop",
    ar: "محل أدوات كهربائية",
    aliases: [
      "electric shop",
      "electrical supplies",
      "electric supplies",
      "electricity cables",
      "electrical cables",
      "cable",
      "wire",
      "wires",
      "extension cord",
      "switch",
      "socket",
      "محل أدوات كهربائية",
      "ادوات كهربائية",
      "أدوات كهربائية",
      "كابلات",
      "كابل",
      "سلك",
      "اسلاك",
      "أسلاك",
      "مشترك",
      "مفاتيح",
      "برايز",
      "فيش",
      "لمبات",
    ],
  },
  {
    en: "Restaurant",
    ar: "مطعم",
    aliases: ["restaurant", "مطعم", "أكل", "اكل"],
  },
  {
    en: "Cafe",
    ar: "كافيه",
    aliases: ["cafe", "coffee", "كافيه", "قهوة"],
  },
  {
    en: "Pharmacy",
    ar: "صيدلية",
    aliases: ["pharmacy", "صيدلية", "دواء", "ادوية", "أدوية"],
  },
  {
    en: "Repair",
    ar: "صيانة",
    aliases: ["repair", "maintenance", "fix", "صيانة", "تصليح"],
  },
  {
    en: "Spare Parts",
    ar: "قطع غيار",
    aliases: ["spare parts", "parts", "قطع غيار"],
  },
  {
    en: "Men's Barber",
    ar: "حلاقة رجالي",
    aliases: [
      "men's barber",
      "mens barber",
      "men barber",
      "barber shop",
      "barbershop",
      "barber",
      "haircut",
      "hair cuts",
      "hair cut",
      "men's haircut",
      "mens haircut",
      "صالون رجالي",
      "حلاقة رجالي",
      "حلاقة",
      "حلاق",
    ],
  },
  {
    en: "Beauty Salon",
    ar: "تجميل نسائي",
    aliases: ["beauty salon", "women salon", "hair salon", "beauty center", "salon", "تجميل", "تجميل نسائي", "كوافير", "صالون تجميل"],
  },
  {
    en: "Poultry Shop",
    ar: "محل دواجن",
    aliases: ["poultry shop", "chicken shop", "fresh chicken", "دواجن", "محل دواجن", "فراخ", "فراخ طازة", "دجاج"],
  },
] as const;

export type TranslationPair = { en: string; ar: string };
const DYNAMIC_TRANSLATIONS_KEY = "custom_term_translations";
const dynamicTranslations = readAppJsonSync<Record<string, TranslationPair>>(
  DYNAMIC_TRANSLATIONS_KEY,
  {},
  readJson<Record<string, TranslationPair>>(DYNAMIC_TRANSLATIONS_KEY, {})
);
let translationVersion = 0;
const groupsByAlias = buildGroupsByAlias();
const translationListeners = new Set<() => void>();
const pendingTranslations = new Map<string, Promise<TranslationPair | undefined>>();

export function subscribeTermTranslations(listener: () => void) {
  translationListeners.add(listener);
  return () => translationListeners.delete(listener);
}

function notifyTermTranslationChange() {
  translationListeners.forEach((listener) => listener());
}

function normalize(value: string) {
  return normalizeTermForMatch(value);
}

/**
 * Reload the dynamic translation cache from the durable store. Restore calls
 * this after replacing app_json so a same-session restore cannot keep using
 * (and later write back) the stale pre-restore cache (audit LS-06).
 */
export function reloadTermTranslationCache() {
  const reloaded = readAppJsonSync<Record<string, TranslationPair>>(
    DYNAMIC_TRANSLATIONS_KEY,
    {},
    readJson<Record<string, TranslationPair>>(DYNAMIC_TRANSLATIONS_KEY, {})
  );
  for (const key of Object.keys(dynamicTranslations)) {
    delete dynamicTranslations[key];
  }
  Object.assign(dynamicTranslations, reloaded);
  translationVersion += 1;
  notifyTermTranslationChange();
}

export function getTranslatedTerm(value: string, language: string) {
  const normalized = normalize(value);
  const group = groupsByAlias.get(normalized)?.[0];
  if (group) {
    return language === "ar" ? group.ar : group.en;
  }
  const dynamic = dynamicTranslations[normalized];
  if (dynamic) {
    return language === "ar" ? dynamic.ar : dynamic.en;
  }
  return undefined;
}

export function getTermTranslationPair(value: string) {
  const normalized = normalize(value);
  const group = groupsByAlias.get(normalized)?.[0];
  const dynamic = dynamicTranslations[normalized];
  return {
    en: dynamic?.en ?? group?.en,
    ar: dynamic?.ar ?? group?.ar,
  };
}

export function saveTermTranslationPair(term: string, pair: TranslationPair) {
  const normalized = normalize(term);
  const en = pair.en.trim();
  const ar = pair.ar.trim();
  if (!normalized || !en || !ar) {
    return false;
  }
  dynamicTranslations[normalized] = { en, ar };
  translationVersion += 1;
  writeAppJsonSync(DYNAMIC_TRANSLATIONS_KEY, dynamicTranslations);
  notifyTermTranslationChange();
  return true;
}

export function getTermSearchAliases(value: string) {
  const normalized = normalize(value);
  const groups = groupsByAlias.get(normalized) ?? [];
  const dynamic = dynamicTranslations[normalized];
  return Array.from(
    new Set([...groups.flatMap((group) => [group.en, group.ar, ...group.aliases]), ...(dynamic ? [dynamic.en, dynamic.ar] : [])])
  );
}

export function getTermTranslationVersion() {
  return translationVersion;
}

function buildGroupsByAlias() {
  const byAlias = new Map<string, (typeof TERM_GROUPS)[number][]>();
  TERM_GROUPS.forEach((group) => {
    [group.en, group.ar, ...group.aliases].forEach((alias) => {
      const normalized = normalize(alias);
      if (!normalized) {
        return;
      }
      const groups = byAlias.get(normalized) ?? [];
      if (!groups.includes(group)) {
        groups.push(group);
      }
      byAlias.set(normalized, groups);
    });
  });
  return byAlias;
}

export function translateTermAndCache(term: string): Promise<TranslationPair | undefined> {
  const generation = getDataGeneration();
  const normalized = normalize(term);
  if (!normalized || !isDataGenerationCurrent(generation)) return Promise.resolve(undefined);
  const existing = getTermTranslationPair(term);
  if (existing.en && existing.ar) {
    return Promise.resolve({ en: existing.en, ar: existing.ar });
  }
  const pending = pendingTranslations.get(normalized);
  if (pending) return pending;

  const request = translateTermAndCacheUncached(term, normalized, generation).finally(() => {
    if (pendingTranslations.get(normalized) === request) pendingTranslations.delete(normalized);
  });
  pendingTranslations.set(normalized, request);
  return request;
}

export async function translateTermsAndCache(terms: string[], concurrency = 3) {
  const uniqueTerms = Array.from(new Map(terms.map((term) => [normalize(term), term.trim()])).values()).filter(Boolean);
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < uniqueTerms.length) {
      const term = uniqueTerms[nextIndex++];
      try {
        await translateTermAndCache(term);
      } catch {
        // Best-effort translation should never block app screens or saved data.
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), uniqueTerms.length) }, worker));
}

async function translateTermAndCacheUncached(term: string, normalized: string, generation: number): Promise<TranslationPair | undefined> {
  if (!isDataGenerationCurrent(generation)) return undefined;

  if (!(await hasAiApiKey())) {
    return undefined;
  }

  try {
    const text = await generateAiContent({
      contents: `Translate the local directory term "${term}" into both English and Arabic. The term may be a shop category, tag, service, product, or shopping item. Return a JSON object with keys "en" and "ar". Example: {"en": "Grocery", "ar": "بقالة"}. Do not return any other text.`,
      config: {
        responseMimeType: "application/json",
      },
    });

    if (text) {
      const parsed = JSON.parse(text) as TranslationPair;
      if (parsed.en && parsed.ar) {
        const pair = {
          en: parsed.en.trim(),
          ar: parsed.ar.trim(),
        };
        if (!isDataGenerationCurrent(generation)) return undefined;
        dynamicTranslations[normalized] = pair;
        translationVersion += 1;
        writeAppJsonSync(DYNAMIC_TRANSLATIONS_KEY, dynamicTranslations);
        notifyTermTranslationChange();
        return pair;
      }
    }
  } catch {
    // Translation is a best-effort enhancement; failure should not affect saved local data.
  }
  return undefined;
}
