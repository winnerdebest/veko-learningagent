import { requireOptionalNativeModule } from 'expo-modules-core';

const MAX_NOTE_IMAGE_DIM = 1400;
const JPEG_QUALITY = 0.72;

export interface UploadablePhoto {
  uri: string;
  name: string;
  mimeType: string;
}

/**
 * Downscales high-resolution phone photos (e.g. 12MP-48MP camera shots or large PNG screenshots)
 * to <= 1400px JPEG before uploading so transfers over Wi-Fi/cellular are 5x-8x smaller.
 * Safely feature-detects ExpoImageManipulator so older binaries never crash before a native rebuild.
 */
export async function optimizePhotoForUpload(input: {
  uri: string;
  name: string;
  mimeType: string;
  width?: number;
  height?: number;
}): Promise<UploadablePhoto> {
  const fallback: UploadablePhoto = {
    uri: input.uri,
    name: input.name,
    mimeType: input.mimeType,
  };

  // Feature-detect native module so existing binaries prior to EAS rebuild fall back seamlessly
  if (!requireOptionalNativeModule('ExpoImageManipulator')) {
    return fallback;
  }

  try {
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const w = input.width || 0;
    const h = input.height || 0;
    const longest = Math.max(w, h);
    const isJpeg = (input.mimeType || '').toLowerCase().includes('jpeg') || (input.mimeType || '').toLowerCase().includes('jpg');

    // Already small JPEG: skip unnecessary re-encode
    if (longest > 0 && longest <= MAX_NOTE_IMAGE_DIM && isJpeg) {
      return fallback;
    }

    const actions: { resize: { width?: number; height?: number } }[] = [];
    if (longest > MAX_NOTE_IMAGE_DIM) {
      if (w >= h) {
        actions.push({ resize: { width: MAX_NOTE_IMAGE_DIM } });
      } else {
        actions.push({ resize: { height: MAX_NOTE_IMAGE_DIM } });
      }
    } else if (longest === 0) {
      actions.push({ resize: { width: MAX_NOTE_IMAGE_DIM } });
    }

    const result = await manipulateAsync(input.uri, actions, {
      compress: JPEG_QUALITY,
      format: SaveFormat.JPEG,
    });

    const jpgName = input.name.replace(/\.(png|heic|heif|webp)$/i, '.jpg');
    return {
      uri: result.uri,
      name: jpgName.endsWith('.jpg') || jpgName.endsWith('.jpeg') ? jpgName : `${jpgName}.jpg`,
      mimeType: 'image/jpeg',
    };
  } catch {
    return fallback;
  }
}
