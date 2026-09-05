import { CATEGORY_ALIASES, FIXED_CATEGORIES } from "../constants/categories";
import { loadManagedTermsSync, replaceManagedTermsSync } from "./appDatabase";
import { readJson } from "./storage";
import { formatCustomTerm, getTermCompactIdentityKey, getTermIdentityKey } from "./termFormatting";
import { getTermSearchAliases } from "./termTranslations";

const CATEGORIES_KEY = "managed_categories";
const MAX_CATEGORY_LENGTH = 60;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

export function getManagedCategories() {
  const legacy = normalizeCategoryList(readJson<string[]>(CATEGORIES_KEY, FIXED_CATEGORIES));
  return normalizeCategoryList(loadManagedTermsSync("category", legacy));
}

export function saveManagedCategories(categories: string[]) {
  const normalized = normalizeCategoryList(categories);
  replaceManagedTermsSync("category", normalized);
  return normalized;
}

export function cleanCategoryName(value: string) {
  return formatCustomTerm(value.replace(CONTROL_CHARS, " ")).slice(0, MAX_CATEGORY_LENGTH);
}

export function getCategoryAliases(category: string) {
  return CATEGORY_ALIASES[category] ?? [];
}

export function sameCategoryName(first: string, second: string) {
  const firstKeys = getCategoryIdentityKeys(first);
  const secondKeys = new Set(getCategoryIdentityKeys(second));
  return firstKeys.some((key) => secondKeys.has(key));
}

function normalizeCategoryList(categories: unknown) {
  if (!Array.isArray(categories)) {
    return FIXED_CATEGORIES;
  }

  const seen = new Set<string>();
  const clean = categories
    .map((category) => cleanCategoryName(String(category)))
    .filter((category) => {
      const keys = getCategoryIdentityKeys(category);
      if (!category || keys.some((key) => seen.has(key))) {
        return false;
      }
      keys.forEach((key) => seen.add(key));
      return true;
    });

  return clean.length > 0 ? clean : FIXED_CATEGORIES;
}

function getCategoryIdentityKeys(value: string) {
  const terms = [value, formatCustomTerm(value), ...getTermSearchAliases(value)];
  return Array.from(new Set(terms.flatMap((term) => [getTermIdentityKey(term), getTermCompactIdentityKey(term)]).filter(Boolean)));
}
