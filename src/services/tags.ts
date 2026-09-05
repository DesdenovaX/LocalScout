import { loadManagedTermsSync, replaceManagedTermsSync } from "./appDatabase";
import { readJson } from "./storage";
import { formatCustomTerm, getTermCompactIdentityKey, getTermIdentityKey } from "./termFormatting";
import { getTermSearchAliases } from "./termTranslations";

const TAGS_KEY = "managed_tags";
const MAX_TAG_LENGTH = 60;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

export function getManagedTags() {
  const legacy = normalizeTagList(readJson<string[]>(TAGS_KEY, []));
  return normalizeTagList(loadManagedTermsSync("tag", legacy));
}

export function saveManagedTags(tags: string[]) {
  const normalized = normalizeTagList(tags);
  replaceManagedTermsSync("tag", normalized);
  return normalized;
}

export function cleanTagName(value: string) {
  return formatCustomTerm(value.replace(CONTROL_CHARS, " ")).slice(0, MAX_TAG_LENGTH);
}

export function sameTagName(first: string, second: string) {
  const firstKeys = getTagIdentityKeys(first);
  const secondKeys = new Set(getTagIdentityKeys(second));
  return firstKeys.some((key) => secondKeys.has(key));
}

function normalizeTagList(tags: unknown) {
  if (!Array.isArray(tags)) {
    return [];
  }

  const seen = new Set<string>();
  return tags
    .map((tag) => cleanTagName(String(tag)))
    .filter((tag) => {
      const keys = getTagIdentityKeys(tag);
      if (!tag || keys.some((key) => seen.has(key))) {
        return false;
      }
      keys.forEach((key) => seen.add(key));
      return true;
    });
}

function getTagIdentityKeys(value: string) {
  const terms = [value, formatCustomTerm(value), ...getTermSearchAliases(value)];
  return Array.from(new Set(terms.flatMap((term) => [getTermIdentityKey(term), getTermCompactIdentityKey(term)]).filter(Boolean)));
}
