/**
 * A place needs a location and category. Manual entries also require a name,
 * and can be saved without a photo. Returning the translation key (instead of
 * rendering anything) keeps the rule testable on its own and in one place.
 */
export type PlaceFormGateInput = {
  photoCount: number;
  hasLocation: boolean;
  categoryCount: number;
  manualEntry?: boolean;
  name?: string;
};

export type PlaceFormMissingField = "add.missingPhoto" | "add.missingLocation" | "add.missingCategory" | "add.missingName";

export function getMissingPlaceField(input: PlaceFormGateInput): PlaceFormMissingField | undefined {
  if (input.manualEntry && !input.name?.trim()) {
    return "add.missingName";
  }
  if (input.photoCount === 0 && !input.manualEntry) {
    return "add.missingPhoto";
  }
  if (!input.hasLocation) {
    return "add.missingLocation";
  }
  if (input.categoryCount === 0) {
    return "add.missingCategory";
  }
  return undefined;
}
