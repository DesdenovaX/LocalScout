import type { Place, PlaceDraft, PlaceLocation } from "../types/place";
import type { ExtractedPlacePhotoDetails } from "./photoExtraction";
import { distanceMeters } from "./location";

export const MANUAL_PLACE_VERIFICATION_RADIUS_METERS = 100;

export function getPinnedLocation(lngLat: readonly number[]): PlaceLocation | undefined {
  const [longitude, latitude] = lngLat;
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : undefined;
}

export function shouldOfferManualVerification(place: Place, distance: number) {
  return place.needsPhotoVerification === true && Number.isFinite(distance) && distance >= 0 && distance <= MANUAL_PLACE_VERIFICATION_RADIUS_METERS;
}

export type ManualPhotoProof = { uri: string; name: string; location: PlaceLocation };

export function samePlaceName(a: string, b: string) {
  const normalize = (name: string) => name.normalize("NFKC").toLocaleLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g, "").replace(/[\p{P}\p{S}\s]/gu, "");
  return Boolean(normalize(a)) && normalize(a) === normalize(b);
}

export function hasPlacePhotoEvidence(details: ExtractedPlacePhotoDetails) {
  return details.isPlacePhoto === true && Boolean(details.placeName?.trim()) &&
    typeof details.nameConfidence === "number" && Number.isFinite(details.nameConfidence) && details.nameConfidence >= 0.85 && details.nameConfidence <= 1;
}

export function isManualPhotoVerified(proofs: ManualPhotoProof[], photos: string[], name: string, location?: PlaceLocation) {
  return Boolean(location && proofs.some((proof) => photos.includes(proof.uri) && samePlaceName(proof.name, name) &&
    Number.isFinite(distanceMeters(proof.location, location)) && distanceMeters(proof.location, location) <= MANUAL_PLACE_VERIFICATION_RADIUS_METERS));
}

// Callers must have reviewed strong visual evidence from a live place photo.
export async function verifyManualPlaceWithPhoto(
  placeId: string,
  photo: string,
  operations: {
    getPlace: (id: string) => Promise<Place | undefined>;
    updatePlace: (id: string, draft: Partial<PlaceDraft>) => Promise<void>;
  },
  proof?: ManualPhotoProof
) {
  const place = await operations.getPlace(placeId);
  if (!place?.needsPhotoVerification) return false;
  if (!proof || proof.uri !== photo || !isManualPhotoVerified([proof], [photo], place.name ?? "", place.location)) return false;
  const photos = [...new Set([...place.photos, photo])];
  if (photos.length > 5) return false;
  await operations.updatePlace(placeId, { photos, needsPhotoVerification: false });
  return true;
}

export function getManualVerificationPlaceId(data?: Record<string, unknown>) {
  return data?.type === "manual-place-verification" && typeof data.placeId === "string" && data.placeId.trim()
    ? data.placeId
    : undefined;
}
