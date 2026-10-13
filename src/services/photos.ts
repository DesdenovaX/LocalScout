import { File, Directory, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Image as RNImage } from "react-native";
import { v4 as uuid } from "uuid";

export type PhotoCrop = {
  originX: number;
  originY: number;
  width: number;
  height: number;
};

type StorePhotoOptions = {
  maxWidth?: number;
  quality?: number;
  maxBytes?: number;
  owner?: object;
};

const DEFAULT_PHOTO_MAX_WIDTH = 1800;
const DEFAULT_PHOTO_QUALITY = 0.88;
const DEFAULT_PHOTO_MAX_BYTES = 1200 * 1024;
const TEXT_PHOTO_MAX_WIDTH = 2400;
const TEXT_PHOTO_QUALITY = 0.94;
const TEXT_PHOTO_MAX_BYTES = 2600 * 1024;

export async function compressAndStorePhoto(uri: string, crop?: PhotoCrop, options: StorePhotoOptions = {}) {
  let quality = options.quality ?? (crop ? TEXT_PHOTO_QUALITY : DEFAULT_PHOTO_QUALITY);
  const maxWidth = options.maxWidth ?? (crop ? TEXT_PHOTO_MAX_WIDTH : DEFAULT_PHOTO_MAX_WIDTH);
  const maxBytes = options.maxBytes ?? (crop ? TEXT_PHOTO_MAX_BYTES : DEFAULT_PHOTO_MAX_BYTES);
  const sourceSize = await getImageSize(uri);
  const effectiveSourceWidth = crop?.width ?? sourceSize.width;

  const buildContext = (resizeWidth: number) => {
    let context = ImageManipulator.manipulate(uri);
    if (crop) {
      context = context.crop(crop);
    }
    if (resizeWidth > 0 && (!effectiveSourceWidth || effectiveSourceWidth > resizeWidth)) {
      context = context.resize({ width: resizeWidth });
    }
    return context;
  };

  let resizeWidth = effectiveSourceWidth > 0 ? Math.min(maxWidth, effectiveSourceWidth) : maxWidth;
  let result = await buildContext(resizeWidth)
    .renderAsync()
    .then((ref) => ref.saveAsync({ compress: quality, format: SaveFormat.JPEG }));

  let file = new File(result.uri);

  // Keep the captured resolution for as long as possible. Reduce JPEG quality
  // first, then reduce dimensions only if the file still exceeds its size cap.
  while (file.exists && file.size && file.size > maxBytes && quality > 0.7) {
    quality = Math.max(0.7, quality - 0.06);
    result = await buildContext(resizeWidth)
      .renderAsync()
      .then((ref) => ref.saveAsync({ compress: quality, format: SaveFormat.JPEG }));
    file = new File(result.uri);
  }

  while (file.exists && file.size && file.size > maxBytes && resizeWidth > 900) {
    resizeWidth = Math.max(900, Math.round(resizeWidth * 0.9));
    result = await buildContext(resizeWidth)
      .renderAsync()
      .then((ref) => ref.saveAsync({ compress: quality, format: SaveFormat.JPEG }));
    file = new File(result.uri);
  }

  const directory = new Directory(Paths.document, "places");
  if (!directory.exists) {
    await directory.create({ intermediates: true, idempotent: true });
  }

  const destinationFile = new File(directory, `${uuid()}.jpg`);
  if (options.owner) retainPhoto(options.owner, destinationFile.uri);
  try {
    await file.copy(destinationFile);
  } catch (error) {
    if (options.owner) releasePhoto(options.owner, destinationFile.uri);
    deletePhotoFileIfUnreferenced(destinationFile.uri);
    throw error;
  }

  return destinationFile.uri;
}

export async function cropPhotoToCache(uri: string, crop: PhotoCrop) {
  const result = await ImageManipulator.manipulate(uri)
    .crop(crop)
    .renderAsync()
    .then((ref) => ref.saveAsync({ compress: 0.97, format: SaveFormat.JPEG }));
  return result.uri;
}

export async function normalizePhotoForReview(uri: string) {
  const size = await getImageSize(uri);
  const width = size.width > 8 ? Math.max(8, Math.min(2400, size.width - 1)) : 1600;
  const result = await ImageManipulator.manipulate(uri)
    .resize({ width })
    .renderAsync()
    .then((ref) => ref.saveAsync({ compress: 0.95, format: SaveFormat.JPEG }));
  return result.uri;
}

// Leases protect files attached to active drafts or queued writes from orphan sweeps.
const photoLeases = new Map<object, Set<string>>();
export function retainPhoto(owner: object, uri: string) {
  const uris = photoLeases.get(owner) ?? new Set<string>();
  uris.add(uri);
  photoLeases.set(owner, uris);
}
export function releasePhoto(owner: object, uri: string) {
  photoLeases.get(owner)?.delete(uri);
}
export function releasePhotos(owner: object) {
  photoLeases.delete(owner);
}
function isLeasedPhoto(uri: string) {
  return [...photoLeases.values()].some((uris) => uris.has(uri));
}

// CR-29: photo files live in document/places; when references disappear
// (place deleted, draft abandoned, photo removed, restore replaced) the
// unreferenced files must be deleted. Shared references (a file referenced
// by another saved place) are preserved.
export function isPlacePhotoUri(uri: string): boolean {
  try {
    const file = new File(uri);
    return file.exists && file.uri.startsWith(new Directory(Paths.document, "places").uri.replace(/\/$/, "") + "/");
  } catch {
    return false;
  }
}

export function deletePhotoFileIfUnreferenced(uri: string | undefined, ...stillReferenced: (string | undefined)[]): boolean {
  if (!uri || !isPlacePhotoUri(uri) || isLeasedPhoto(uri)) {
    return false;
  }
  // A URI referenced by any remaining consumer must not be deleted.
  if (stillReferenced.some((reference) => reference === uri)) {
    return false;
  }
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
      return true;
    }
  } catch {
    // Best-effort: an undeletable file must not break the flow.
  }
  return false;
}

// Conversion must settle all its workers before resolving/rejecting.
// Only files created by this operation can be removed on failure.
export async function withPhotoImport<T>(
  convert: (track: (uri: string) => void) => Promise<T>,
  commit: (value: T, markCommitted: () => void) => Promise<unknown>
): Promise<T> {
  const owner = {};
  const written: string[] = [];
  let committed = false;
  try {
    const result = await convert((uri) => {
      written.push(uri);
      retainPhoto(owner, uri);
    });
    await commit(result, () => {
      committed = true;
    });
    committed = true;
    return result;
  } finally {
    releasePhotos(owner);
    if (!committed) for (const uri of written) deletePhotoFileIfUnreferenced(uri);
  }
}

export async function sweepUnreferencedPhotos(referencedUris: Set<string>) {
  // Delete every file under document/places that is not referenced by any
  // saved place (called after whole-dataset replacements/restores).
  try {
    const directory = new Directory(Paths.document, "places");
    if (!directory.exists) {
      return;
    }
    for (const entry of directory.list()) {
      if (entry instanceof File && !referencedUris.has(entry.uri)) deletePhotoFileIfUnreferenced(entry.uri);
    }
  } catch {
    // Best-effort sweep: never fail the restore because cleanup errored.
  }
}

export async function clearStoredPlacePhotos() {
  await sweepUnreferencedPhotos(new Set());
}

function getImageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    RNImage.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve({ width: 0, height: 0 })
    );
  });
}
