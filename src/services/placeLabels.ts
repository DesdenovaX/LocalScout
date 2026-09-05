import type { Place } from "../types/place";
import { getCanonicalCategory, getCategoryDisplayLabel, getCategorySearchTerms } from "./categoryLabels";
import { getFuzzySuggestions } from "./fuzzyMatch";
import { formatCustomTerm, getTermCompactIdentityKey } from "./termFormatting";

export function getPlaceDisplayName(place: Place, fallback: string) {
  return cleanPlaceTerm(place.name) || firstCleanTerm(place.keywords) || firstCleanTerm(place.categories) || fallback;
}

export function getPlaceSearchTerms(place: Place, managedCategories?: string[]) {
  const categoryTerms = getPlaceCategoryTerms(place, managedCategories).flatMap(getCategorySearchTerms);
  const tagTerms = getPlaceTagTerms(place).flatMap(getCategorySearchTerms);
  return Array.from(
    new Set([place.name, ...place.keywords, ...place.categories, ...categoryTerms, ...tagTerms].map(cleanPlaceTerm).filter(isString))
  );
}

export function getPlaceCategoryTerms(place: Place, managedCategories?: string[]) {
  const directCategories = place.categories.map(cleanPlaceTerm).filter(isString);
  const inferredCategories = getPlaceTagTerms(place).flatMap((keyword) =>
    getFuzzySuggestions(keyword, 1, managedCategories)
      .filter((suggestion) => suggestion.score >= 86)
      .map((suggestion) => suggestion.value)
  );
  return Array.from(new Set([...directCategories, ...inferredCategories].map((term) => getCanonicalCategory(term, managedCategories))));
}

export function getPlaceDirectoryCategoryTerms(place: Place, managedCategories?: string[]) {
  return Array.from(
    new Set(
      place.categories
        .map(cleanPlaceTerm)
        .filter(isString)
        .map((term) => getCanonicalCategory(term, managedCategories))
    )
  );
}

export function getPlaceDirectoryTagTerms(place: Place, managedTags: string[] = []) {
  const placeName = cleanPlaceTerm(place.name)?.toLocaleLowerCase();
  return Array.from(
    new Set(
      place.keywords
        .map(cleanPlaceTerm)
        .filter(isString)
        .filter((keyword) => keyword.toLocaleLowerCase() !== placeName)
        .map((term) => getCanonicalTag(term, managedTags))
    )
  );
}

export function getPlaceTagTerms(place: Place) {
  const placeName = cleanPlaceTerm(place.name)?.toLocaleLowerCase();
  return place.keywords
    .map(cleanPlaceTerm)
    .filter(isString)
    .filter((keyword) => keyword.toLocaleLowerCase() !== placeName);
}

export function getPlaceDisplayCategoryLabels(place: Place, language: string, limit = 2) {
  return getPlaceDirectoryCategoryTerms(place)
    .map((term) => getCategoryDisplayLabel(term, language))
    .slice(0, limit);
}

export function getPlaceDisplayTagLabels(place: Place, language: string, limit = 3) {
  return getPlaceDirectoryTagTerms(place)
    .map((term) => getCategoryDisplayLabel(term, language))
    .slice(0, limit);
}

export function getPlaceDisplayTags(place: Place, language: string, limit = 3) {
  return [...getPlaceDisplayCategoryLabels(place, language, limit), ...getPlaceDisplayTagLabels(place, language, limit)].slice(0, limit);
}

function firstCleanTerm(values: unknown[]) {
  return values.map(cleanPlaceTerm).find(Boolean);
}

function cleanPlaceTerm(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }
  const clean = value.trim();
  if (!clean || clean.toLocaleLowerCase() === "null" || clean.toLocaleLowerCase() === "undefined") {
    return undefined;
  }
  return clean;
}

function isString(value: string | undefined): value is string {
  return typeof value === "string";
}

function getCanonicalTag(value: string, existingTags: string[]) {
  const clean = formatCustomTerm(value);
  if (!clean) {
    return clean;
  }
  const cleanKey = getTermCompactIdentityKey(clean);
  return existingTags.find((tag) => getTermCompactIdentityKey(tag) === cleanKey) ?? clean;
}
