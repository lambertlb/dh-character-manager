import type { ICharacterPortraitMetadata } from './types';

export const PORTRAIT_MAX_LONG_SIDE = 512;
export const PORTRAIT_QUALITY = 0.75;
export const PORTRAIT_MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const PORTRAIT_MAX_STORED_DATA_URL_BYTES = 300 * 1024;
export const PORTRAIT_UPLOAD_ACCEPT = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/avif',
].join(',');

export const PORTRAIT_UNSUPPORTED_TYPE_MESSAGE = 'Unsupported file type.';
export const PORTRAIT_TOO_LARGE_MESSAGE = 'Image too large.';
export const PORTRAIT_COMPRESSION_FAILED_MESSAGE = 'Compression failed.';

const STORED_PORTRAIT_MIME_TYPES = new Set(['image/webp', 'image/jpeg']);
const INPUT_PORTRAIT_MIME_TYPES = new Set(PORTRAIT_UPLOAD_ACCEPT.split(','));

export function assertSupportedPortraitInput(file: Pick<File, 'type' | 'size'>): void {
  if (!INPUT_PORTRAIT_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error(PORTRAIT_UNSUPPORTED_TYPE_MESSAGE);
  }

  if (file.size > PORTRAIT_MAX_INPUT_BYTES) {
    throw new Error(PORTRAIT_TOO_LARGE_MESSAGE);
  }
}

export function createPortraitMetadata(dataUrl: string): ICharacterPortraitMetadata {
  const mimeType = readDataUrlMimeType(dataUrl);
  const portrait = {
    mimeType,
    dataUrl,
    updatedAt: new Date().toISOString(),
  };
  validatePortraitMetadata(portrait);
  return portrait;
}

export function validatePortraitMetadata(
  portrait: ICharacterPortraitMetadata,
): ICharacterPortraitMetadata {
  const mimeType = portrait.mimeType.toLowerCase();

  if (!STORED_PORTRAIT_MIME_TYPES.has(mimeType)) {
    throw new Error(PORTRAIT_UNSUPPORTED_TYPE_MESSAGE);
  }

  if (portrait.dataUrl.length > PORTRAIT_MAX_STORED_DATA_URL_BYTES) {
    throw new Error(PORTRAIT_TOO_LARGE_MESSAGE);
  }

  if (readDataUrlMimeType(portrait.dataUrl) !== mimeType) {
    throw new Error(PORTRAIT_COMPRESSION_FAILED_MESSAGE);
  }

  return {
    mimeType,
    dataUrl: portrait.dataUrl,
    updatedAt: portrait.updatedAt,
  };
}

export function isStoredPortraitDataUrl(dataUrl: string, mimeType: string): boolean {
  return readDataUrlMimeType(dataUrl) === mimeType;
}

function readDataUrlMimeType(dataUrl: string): string {
  const match = /^data:([^;,]+);base64,/i.exec(dataUrl);
  if (!match) {
    throw new Error(PORTRAIT_COMPRESSION_FAILED_MESSAGE);
  }

  return match[1]!.toLowerCase();
}

export function readStoredPortraitMetadata(value: unknown): ICharacterPortraitMetadata | null {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 3) return null;
  const { mimeType, dataUrl, updatedAt } = value as Partial<ICharacterPortraitMetadata>;
  if (typeof mimeType !== 'string' || typeof dataUrl !== 'string' || typeof updatedAt !== 'string' || !updatedAt.trim()) return null;

  try {
    const metadata = validatePortraitMetadata({ mimeType, dataUrl, updatedAt });
    return metadata.mimeType === mimeType ? metadata : null;
  } catch {
    return null;
  }
}

export async function preparePortraitForStorage(file: File): Promise<ICharacterPortraitMetadata> {
  assertSupportedPortraitInput(file);
  const image = await loadPortraitImage(file);
  const size = scalePortraitSize(readImageWidth(image), readImageHeight(image));
  const canvas = drawPortraitToCanvas(image, size.width, size.height);
  return createPortraitMetadata(readCompressedPortraitDataUrl(canvas));
}

export function readPortraitFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (
    message === PORTRAIT_UNSUPPORTED_TYPE_MESSAGE
      || message === PORTRAIT_TOO_LARGE_MESSAGE
      || message === PORTRAIT_COMPRESSION_FAILED_MESSAGE
  ) {
    return message;
  }

  return PORTRAIT_COMPRESSION_FAILED_MESSAGE;
}

function loadPortraitImage(file: File): Promise<HTMLImageElement> {
  return readFileAsDataUrl(file).then((dataUrl) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(PORTRAIT_COMPRESSION_FAILED_MESSAGE));
    image.src = dataUrl;
  }));
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
        return;
      }

      reject(new Error(PORTRAIT_COMPRESSION_FAILED_MESSAGE));
    };
    reader.onerror = () => reject(new Error(PORTRAIT_COMPRESSION_FAILED_MESSAGE));
    reader.readAsDataURL(file);
  });
}

function readImageWidth(image: HTMLImageElement): number {
  return image.naturalWidth || image.width;
}

function readImageHeight(image: HTMLImageElement): number {
  return image.naturalHeight || image.height;
}

function scalePortraitSize(width: number, height: number): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    throw new Error(PORTRAIT_COMPRESSION_FAILED_MESSAGE);
  }

  const scale = Math.min(1, PORTRAIT_MAX_LONG_SIDE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function drawPortraitToCanvas(
  image: HTMLImageElement,
  width: number,
  height: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error(PORTRAIT_COMPRESSION_FAILED_MESSAGE);
  }

  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

function readCompressedPortraitDataUrl(canvas: HTMLCanvasElement): string {
  const webpDataUrl = canvas.toDataURL('image/webp', PORTRAIT_QUALITY);
  if (isStoredPortraitDataUrl(webpDataUrl, 'image/webp')) {
    return webpDataUrl;
  }

  const jpegDataUrl = canvas.toDataURL('image/jpeg', PORTRAIT_QUALITY);
  if (isStoredPortraitDataUrl(jpegDataUrl, 'image/jpeg')) {
    return jpegDataUrl;
  }

  throw new Error(PORTRAIT_COMPRESSION_FAILED_MESSAGE);
}
