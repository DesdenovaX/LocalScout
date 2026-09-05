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

  // Iterative compression if too large
  while (file.exists && file.size && file.size > maxBytes && quality > 0.66) {
    quality -= 0.06;
    if (resizeWidth > 900) {
      resizeWidth = Math.max(900, Math.round(resizeWidth * 0.9));
    }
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
  await file.copy(destinationFile);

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

export function clearStoredPlacePhotos() {
  const directory = new Directory(Paths.document, "places");
  if (directory.exists) {
    directory.delete();
  }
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
