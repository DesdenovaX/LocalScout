import type { Place } from "../types/place";
import { getCategoryDisplayLabel, getCategorySearchTerms } from "./categoryLabels";
import { getPlaceDirectoryCategoryTerms, getPlaceDirectoryTagTerms } from "./placeLabels";
import { getTermCompactIdentityKey } from "./termFormatting";

export type DirectoryEntryType = "category" | "tag";

export type DirectoryEntry = {
  keyword: string;
  type: DirectoryEntryType;
  label: string;
  searchTerms: string[];
  placeIds: string[];
  count: number;
  latestUpdatedAt: string;
};

type DirectoryCacheEntry = {
  places: Place[];
  managedCategories: string[];
  managedTags: string[];
  language: string;
  entries: DirectoryEntry[];
};

type MutableDirectoryEntry = DirectoryEntry & {
  placeIdSet: Set<string>;
  searchTermSet: Set<string>;
};

const DIRECTORY_CACHE_LIMIT = 8;
const directoryEntryCache: DirectoryCacheEntry[] = [];

export function getCachedDirectoryEntries(places: Place[], managedCategories: string[], managedTags: string[], language: string) {
  const cached = directoryEntryCache.find(
    (entry) =>
      entry.places === places &&
      entry.managedCategories === managedCategories &&
      entry.managedTags === managedTags &&
      entry.language === language
  );
  if (cached) {
    return cached.entries;
  }

  const entries = buildDirectoryEntries(places, managedCategories, managedTags, language);
  directoryEntryCache.unshift({ places, managedCategories, managedTags, language, entries });
  if (directoryEntryCache.length > DIRECTORY_CACHE_LIMIT) {
    directoryEntryCache.pop();
  }
  return entries;
}

export function buildDirectoryEntries(places: Place[], managedCategories: string[], managedTags: string[], language: string) {
  const byKey = new Map<string, MutableDirectoryEntry>();

  places.forEach((place) => {
    const categoryTerms = getPlaceDirectoryCategoryTerms(place, managedCategories);
    const categoryLabelKeys = new Set(
      categoryTerms.map((keyword) => getTermCompactIdentityKey(getCategoryDisplayLabel(keyword, language)))
    );

    categoryTerms.forEach((keyword) => {
      addDirectoryTerm(byKey, place, keyword, "category", language);
    });
    getPlaceDirectoryTagTerms(place, managedTags).forEach((keyword) => {
      if (categoryLabelKeys.has(getTermCompactIdentityKey(getCategoryDisplayLabel(keyword, language)))) {
        return;
      }
      addDirectoryTerm(byKey, place, keyword, "tag", language);
    });
  });

  return Array.from(byKey.values())
    .map(({ placeIdSet: _placeIdSet, searchTermSet: _searchTermSet, ...entry }) => entry)
    .sort((a, b) => typeOrder(a.type) - typeOrder(b.type) || a.label.localeCompare(b.label, language));
}

export function filterDirectoryEntries(entries: DirectoryEntry[], query: string) {
  const cleanQuery = query.trim().toLocaleLowerCase();
  if (!cleanQuery) {
    return entries;
  }
  return entries.filter((entry) =>
    [entry.label, ...entry.searchTerms, entry.type].some((term) => term.toLocaleLowerCase().includes(cleanQuery))
  );
}

export function getTopDirectoryEntries(entries: DirectoryEntry[], type?: DirectoryEntryType, limit = 6) {
  return entries
    .filter((entry) => !type || entry.type === type)
    .sort((a, b) => b.count - a.count || b.latestUpdatedAt.localeCompare(a.latestUpdatedAt))
    .slice(0, limit);
}

export function getPlacesForDirectoryEntry(
  places: Place[],
  keyword: string,
  managedCategories: string[],
  managedTags: string[] = [],
  type?: DirectoryEntryType
) {
  return places.filter((place) => {
    if (type === "category") {
      return getPlaceDirectoryCategoryTerms(place, managedCategories).includes(keyword);
    }
    if (type === "tag") {
      return getPlaceDirectoryTagTerms(place, managedTags).includes(keyword);
    }
    return (
      getPlaceDirectoryCategoryTerms(place, managedCategories).includes(keyword) ||
      getPlaceDirectoryTagTerms(place, managedTags).includes(keyword)
    );
  });
}

function addDirectoryTerm(
  entries: Map<string, MutableDirectoryEntry>,
  place: Place,
  keyword: string,
  type: DirectoryEntryType,
  language: string
) {
  const label = getCategoryDisplayLabel(keyword, language);
  const searchTerms = getCategorySearchTerms(keyword);
  const entryKey = `${type}:${getTermCompactIdentityKey(label) || getTermCompactIdentityKey(keyword)}`;
  const entry = entries.get(entryKey) ?? {
    keyword,
    type,
    label,
    searchTerms,
    placeIds: [],
    placeIdSet: new Set<string>(),
    searchTermSet: new Set(searchTerms),
    count: 0,
    latestUpdatedAt: "",
  };
  if (!entry.placeIdSet.has(place.id)) {
    entry.placeIdSet.add(place.id);
    entry.placeIds.push(place.id);
    entry.count = entry.placeIds.length;
  }
  if (!entry.latestUpdatedAt || place.updatedAt > entry.latestUpdatedAt) {
    entry.latestUpdatedAt = place.updatedAt;
  }
  searchTerms.forEach((term) => entry.searchTermSet.add(term));
  entry.searchTerms = Array.from(entry.searchTermSet);
  entries.set(entryKey, entry);
}

function typeOrder(type: DirectoryEntryType) {
  return type === "category" ? 0 : 1;
}
