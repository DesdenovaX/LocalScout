import { CATEGORY_ALIASES, FIXED_CATEGORIES } from "../constants/categories";
import { formatCustomTerm, getTermCompactIdentityKey, getTermIdentityKey } from "./termFormatting";
import { getTermSearchAliases, getTermTranslationPair, getTermTranslationVersion, getTranslatedTerm } from "./termTranslations";

type CategoryLabel = {
  ar: string;
  en: string;
};

type BilingualParts = {
  english: string;
  arabic: string;
};

const FIXED_CATEGORY_LABELS: Record<string, CategoryLabel> = {
  طباعة: { ar: "طباعة", en: "Printing" },
  "طباعة ألوان": { ar: "طباعة ألوان", en: "Color printing" },
  "صيانة موبايل": { ar: "صيانة موبايل", en: "Mobile repair" },
  "صيانة أجهزة": { ar: "صيانة أجهزة", en: "Device repair" },
  "غسيل هدوم": { ar: "غسيل هدوم", en: "Laundry" },
  مطعم: { ar: "مطعم", en: "Restaurant" },
  كافيه: { ar: "كافيه", en: "Cafe" },
  جزارة: { ar: "جزارة", en: "Butcher" },
  "محل دواجن": { ar: "محل دواجن", en: "Poultry shop" },
  "محل أسماك": { ar: "محل أسماك", en: "Fish shop" },
  "محل بقالة": { ar: "محل بقالة", en: "Grocery" },
  صيدلية: { ar: "صيدلية", en: "Pharmacy" },
  "حلاقة رجالي": { ar: "حلاقة رجالي", en: "Men's Barber" },
  "تجميل نسائي": { ar: "تجميل نسائي", en: "Beauty Salon" },
  "ورشة سيارات": { ar: "ورشة سيارات", en: "Car workshop" },
  بنشر: { ar: "بنشر", en: "Tire repair" },
  "محل خضروات": { ar: "محل خضروات", en: "Vegetable shop" },
  مخبز: { ar: "مخبز", en: "Bakery" },
  "محل إلكترونيات": { ar: "محل إلكترونيات", en: "Electronics shop" },
  "محل أدوات كهربائية": { ar: "محل أدوات كهربائية", en: "Electric shop" },
  خياطة: { ar: "خياطة", en: "Tailor" },
  نظارات: { ar: "نظارات", en: "Optics" },
  أثاث: { ar: "أثاث", en: "Furniture" },
  سباكة: { ar: "سباكة", en: "Plumbing" },
  كهرباء: { ar: "كهرباء", en: "Electrician" },
  دهانات: { ar: "دهانات", en: "Paints" },
  نجارة: { ar: "نجارة", en: "Carpentry" },
};

const KNOWN_CATEGORY_BY_TERM = new Map<string, string>();
const KNOWN_CATEGORY_BY_COMPACT_TERM = new Map<string, string>();
const CATEGORY_CACHE_LIMIT = 3000;
const canonicalCategoryCache = new Map<string, string>();
const displayLabelCache = new Map<string, string>();
const bilingualPartsCache = new Map<string, BilingualParts>();
const searchTermsCache = new Map<string, string[]>();

FIXED_CATEGORIES.forEach((category) => {
  const label = FIXED_CATEGORY_LABELS[category];
  const terms = [category, label?.ar, label?.en, ...(CATEGORY_ALIASES[category] ?? [])].filter(Boolean) as string[];
  terms.forEach((term) => {
    KNOWN_CATEGORY_BY_TERM.set(getTermIdentityKey(term), category);
    KNOWN_CATEGORY_BY_COMPACT_TERM.set(getTermCompactIdentityKey(term), category);
  });
});

export function getCanonicalCategory(value: string, existingTerms: string[] = []) {
  const cacheKey = `${getTermTranslationVersion()}:${value}:${existingTerms.join("\u0001")}`;
  const cached = canonicalCategoryCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const clean = formatCustomTerm(value);
  if (!clean) {
    return clean;
  }

  const known = getKnownCategoryMatch(clean);
  if (known) {
    setBoundedCache(canonicalCategoryCache, cacheKey, known);
    return known;
  }

  const existing = existingTerms.length ? getExistingTermMatch(clean, existingTerms) : undefined;
  if (existing) {
    setBoundedCache(canonicalCategoryCache, cacheKey, existing);
    return existing;
  }

  setBoundedCache(canonicalCategoryCache, cacheKey, clean);
  return clean;
}

export function getCategoryDisplayLabel(value: string, language: string) {
  const cacheKey = `${getTermTranslationVersion()}:${language}:${value}`;
  const cached = displayLabelCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const canonical = getCanonicalCategory(value);
  const label = FIXED_CATEGORY_LABELS[canonical];
  const override = getTermTranslationPair(value);
  if (!label) {
    const display =
      language === "ar"
        ? (override.ar ?? getTranslatedTerm(value, language) ?? formatCustomTerm(value))
        : (override.en ?? getTranslatedTerm(value, language) ?? formatCustomTerm(value));
    setBoundedCache(displayLabelCache, cacheKey, display);
    return display;
  }
  const display = language === "ar" ? (override.ar ?? label.ar) : (override.en ?? label.en);
  setBoundedCache(displayLabelCache, cacheKey, display);
  return display;
}

export function getCategoryBilingualLabel(value: string) {
  const { english, arabic } = getCategoryBilingualParts(value);
  return getBilingualLabel(english, arabic);
}

export function getCategoryBilingualParts(value: string) {
  const cacheKey = `${getTermTranslationVersion()}:${value}`;
  const cached = bilingualPartsCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const canonical = getCanonicalCategory(value);
  const label = FIXED_CATEGORY_LABELS[canonical];
  const override = getTermTranslationPair(value);
  const english = override.en ?? label?.en ?? getTranslatedTerm(value, "en") ?? formatCustomTerm(value);
  const arabic = override.ar ?? label?.ar ?? getTranslatedTerm(value, "ar") ?? formatCustomTerm(value);
  const parts = { english, arabic };
  setBoundedCache(bilingualPartsCache, cacheKey, parts);
  return parts;
}

export function getCategorySearchTerms(value: string) {
  const cacheKey = `${getTermTranslationVersion()}:${value}`;
  const cached = searchTermsCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const canonical = getCanonicalCategory(value);
  const label = FIXED_CATEGORY_LABELS[canonical];
  if (!label) {
    const terms = Array.from(new Set([value, formatCustomTerm(value), ...getTermSearchAliases(value)]));
    setBoundedCache(searchTermsCache, cacheKey, terms);
    return terms;
  }
  const terms = Array.from(new Set([canonical, label.ar, label.en, ...(CATEGORY_ALIASES[canonical] ?? [])]));
  setBoundedCache(searchTermsCache, cacheKey, terms);
  return terms;
}

function getKnownCategoryMatch(value: string) {
  return KNOWN_CATEGORY_BY_TERM.get(getTermIdentityKey(value)) ?? KNOWN_CATEGORY_BY_COMPACT_TERM.get(getTermCompactIdentityKey(value));
}

function getExistingTermMatch(value: string, existingTerms: string[]) {
  const incomingKeys = getComparableKeys(value);
  return existingTerms.find((term) => {
    const candidateKeys = getComparableKeys(term);
    return candidateKeys.some((key) => incomingKeys.includes(key));
  });
}

function getComparableKeys(value: string) {
  const terms = [value, formatCustomTerm(value), ...getTermSearchAliases(value)];
  return Array.from(new Set(terms.flatMap((term) => [getTermIdentityKey(term), getTermCompactIdentityKey(term)]).filter(Boolean)));
}

function getBilingualLabel(english: string, arabic: string) {
  const enKey = getTermCompactIdentityKey(english);
  const arKey = getTermCompactIdentityKey(arabic);
  if (!english || !arabic || enKey === arKey) {
    return english || arabic;
  }
  return `${english} / ${arabic}`;
}

function setBoundedCache<T>(cache: Map<string, T>, key: string, value: T) {
  if (cache.size >= CATEGORY_CACHE_LIMIT) {
    cache.clear();
  }
  cache.set(key, value);
}
