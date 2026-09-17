/**
 * The single gate for the place form: a place needs a photo, a location and a
 * category before it can be saved. Returning the translation key (instead of
 * rendering anything) keeps the rule testable on its own and in one place.
 */
export type PlaceFormGateInput = {
  photoCount: number;
  hasLocation: boolean;
  categoryCount: number;
};

export type PlaceFormMissingField = "add.missingPhoto" | "add.missingLocation" | "add.missingCategory";

export function getMissingPlaceField(input: PlaceFormGateInput): PlaceFormMissingField | undefined {
  if (input.photoCount === 0) {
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
