const SMALL_ENGLISH_WORDS = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "the", "to", "with"]);
const NORMALIZE_CACHE_LIMIT = 5000;
const normalizeCache = new Map<string, string>();

export function formatCustomTerm(value: string) {
  const clean = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || !/[A-Za-z]/.test(clean) || /[^\x00-\x7F]/.test(clean)) {
    return clean;
  }

  return clean
    .split(" ")
    .map((word, index) => formatEnglishWord(word, index))
    .join(" ");
}

function formatEnglishWord(word: string, index: number) {
  if (/^[A-Z0-9]{2,}$/.test(word)) {
    return word;
  }

  return word
    .split(/([-/.])/)
    .map((part) => {
      if (/[-/.]/.test(part)) {
        return part;
      }
      const lower = part.toLocaleLowerCase();
      if (index > 0 && SMALL_ENGLISH_WORDS.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toLocaleUpperCase() + lower.slice(1);
    })
    .join("");
}

export function getTermIdentityKey(value: string) {
  return normalizeTermForMatch(value);
}

export function getTermCompactIdentityKey(value: string) {
  return normalizeTermForMatch(value).replace(/\s+/g, "");
}

export function normalizeTermForMatch(value: string) {
  const cached = normalizeCache.get(value);
  if (cached !== undefined) {
    return cached;
  }

  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
    .trim()
    .toLocaleLowerCase()
    .replace(/&/g, " and ")
    .replace(/[إأآا]/g, "ا")
    .replace(/[ى]/g, "ي")
    .replace(/[ة]/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\bmens\b/g, "men")
    .replace(/\bwomens\b/g, "women")
    .replace(/\s+/g, " ");

  if (normalizeCache.size >= NORMALIZE_CACHE_LIMIT) {
    normalizeCache.clear();
  }
  normalizeCache.set(value, normalized);
  return normalized;
}
