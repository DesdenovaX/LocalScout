const ARABIC_SCRIPT = /[\u0600-\u06ff]/u;
const LATIN_SCRIPT = /[A-Za-z]/u;

/**
 * Keep AI suggestions readable in the current interface language without
 * discarding a list that has no terms in that script.
 */
export function getLocalizedSuggestionTerms(values: string[], language: string) {
  const cleanValues = values.map((value) => value.trim()).filter(Boolean);
  const prefersArabic = language.toLocaleLowerCase().startsWith("ar");
  const matchesPreferredScript = (value: string) => (prefersArabic ? ARABIC_SCRIPT.test(value) : LATIN_SCRIPT.test(value));
  const hasPreferredScript = cleanValues.some(matchesPreferredScript);
  const candidates = hasPreferredScript ? cleanValues.filter(matchesPreferredScript) : cleanValues;
  const seen = new Set<string>();

  return candidates.filter((value) => {
    const key = value.normalize("NFKD").toLocaleLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
