import type { Place } from "../types/place";

export function buildPlaceById(places: Place[]) {
  return new Map(places.map((place) => [place.id, place]));
}

export function getPlacesByIds(placeById: Map<string, Place>, placeIds: string[] = []) {
  return placeIds.map((id) => placeById.get(id)).filter(isPlace);
}

function isPlace(place: Place | undefined): place is Place {
  return Boolean(place);
}
