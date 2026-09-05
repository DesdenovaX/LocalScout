import { getFuzzySuggestions, FuzzySuggestion } from "./fuzzyMatch";

const STRONG_MATCH_SCORE = 58;
const DISPLAY_MATCH_SCORE = 42;

export function getShoppingCategorySuggestions(input: string, limit = 5): FuzzySuggestion[] {
  return getFuzzySuggestions(input, limit).filter((suggestion) => suggestion.score >= DISPLAY_MATCH_SCORE);
}

export function getBestShoppingCategory(input: string, selectedCategory?: string) {
  const cleanSelected = selectedCategory?.trim();
  if (cleanSelected) {
    return cleanSelected;
  }
  const best = getShoppingCategorySuggestions(input, 1)[0];
  return best && best.score >= STRONG_MATCH_SCORE ? best.value : undefined;
}
