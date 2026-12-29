export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);
const MAX_EDGE = 1600;
const JPEG_QUALITY_STEPS = [0.86, 0.72, 0.6];
const SHRINK_TARGET_BYTES = 2 * 1024 * 1024;

export class PhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PhotoError';
  }
}

export interface PreparedPhoto {
  blob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  bytes: number;
  originalName: string;
  wasHeic: boolean;
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

export function formatPhotoBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function fileExtension(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot + 1) : '';
}

function looksLikeHeic(file: File): boolean {
  return /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
}

export function validatePhotoFile(file: File): void {
  const mime = (file.type || '').toLowerCase();
  const extension = fileExtension(file.name);
  const extensionOk = ALLOWED_EXTENSIONS.has(extension);
  const mimeOk = ALLOWED_MIME.has(mime) || mime === '' || mime === 'application/octet-stream';
  const typeOk = ALLOWED_MIME.has(mime) || (extensionOk && mimeOk);
  if (!typeOk) {
    throw new PhotoError('That file is not a supported photo. Pick a JPEG, PNG, WebP or HEIC image.');
  }
  if (file.size === 0) {
    throw new PhotoError('That photo file is empty. Pick another one.');
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new PhotoError('That photo is larger than 10 MB. Pick a smaller photo or take a new one.');
  }
}

async function decodeImage(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Some browsers cannot decode HEIC with createImageBitmap. Try the image element below.
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.decoding = 'async';
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Image decode failed'));
      element.src = url;
    });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('Image has no size');
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not make the photo smaller'));
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Checks the chosen file, turns it upright, shrinks its long edge to 1600px,
 * and turns it into a fast-loading JPEG. HEIC files work when the browser can
 * decode them (iPhone and iPad can).
 */
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  validatePhotoFile(file);
  const heic = looksLikeHeic(file);

  let decoded: DecodedImage;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw new PhotoError(
      heic
        ? 'This browser could not open that HEIC photo. Pick it from Photos on an iPhone or iPad, or choose a JPEG, PNG or WebP copy.'
        : 'This photo could not be opened. Pick a different photo or a JPEG copy of it.',
    );
  }

  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new PhotoError('This device could not prepare the photo. Pick another one.');

    context.fillStyle = '#fffaf2';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(decoded.source, 0, 0, width, height);

    let blob: Blob | null = null;
    for (const quality of JPEG_QUALITY_STEPS) {
      blob = await encodeJpeg(canvas, quality);
      if (blob.size <= SHRINK_TARGET_BYTES) break;
    }
    if (!blob) throw new PhotoError('This device could not prepare the photo. Pick another one.');
    if (blob.size > MAX_PHOTO_BYTES) {
      throw new PhotoError('This photo is still too large after shrinking. Pick a smaller one.');
    }

    return {
      blob,
      previewUrl: URL.createObjectURL(blob),
      width,
      height,
      bytes: blob.size,
      originalName: file.name || 'photo',
      wasHeic: heic,
    };
  } finally {
    decoded.cleanup();
  }
}
