import { parseLicenceBarcode, type LicenceRead } from './licence-barcode';

/** Turns barcode text into what the caller wants: the kiosk's minimal read, or the desk's full details. */
export type LicenceParser<T> = (text: string) => T | null;

/**
 * Reads the barcode on a US driver's license or state ID from a camera frame, in the browser.
 *
 * The decoder is zxing-wasm (MIT; ZXing-C++ compiled to WebAssembly). Safari, which the kiosk iPads
 * run, has no built-in barcode reader, so this is what makes it work there. The decoder's .wasm file
 * is served from this site (public/vendor/zxing-wasm/<version>/), not from a CDN: nothing about the
 * card leaves the kiosk except what the API is sent, and the kiosk does not depend on a third party.
 * lib/licence-reader.test.ts fails if that file and the installed package drift apart.
 *
 * Everything here fails quietly: a browser that cannot run the decoder (an old one, or a page policy
 * that blocks WebAssembly) just never finds a barcode, and staff check the ID from the photo as before.
 */

type Reader = typeof import('zxing-wasm/reader');

let loading: Promise<Reader | null> | null = null;
/** The kiosk stays on one page all day: a failed start is tried again after a minute, not given up on. */
const RETRY_LOAD_MS = 60_000;
let retryLoadAt = 0;
/** Reads that threw in a row; past this many the decoder is treated as unusable until the page reloads. */
const MAX_FAILURES = 5;
let failures = 0;

/**
 * The decoder only finds a barcode tilted by up to about 4 degrees, and nobody holds a card that
 * level. When a frame has no barcode as it is, one turned copy of it is tried as well, a different
 * turn each frame: together these cover about 18 degrees either way, in under two seconds of frames.
 */
export const STRAIGHTEN_DEGREES = [5, -5, 10, -10, 15, -15] as const;
let nextTurn = 0;

/**
 * A grey copy of the frame turned about its centre (by `degrees`, clockwise as seen), the same size.
 * What turns in from outside the frame (and the last row and column) is mid-grey. Plain JavaScript, so it runs on any
 * browser the decoder does: about a million pixels, a few tens of milliseconds on an iPad.
 */
export function rotateFrame(frame: ImageData, degrees: number): ImageData {
  const { width: w, height: h, data } = frame;
  const grey = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < grey.length; i++, j += 4) grey[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  const t = (degrees * Math.PI) / 180;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  const cx = (w - 1) / 2;
  const cy = (h - 1) / 2;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0; x < w; x++, o += 4) {
      // The source point that lands on (x, y): turn (x, y) back by `degrees`.
      const dx = x - cx;
      const dy = y - cy;
      const sx = cos * dx + sin * dy + cx;
      const sy = -sin * dx + cos * dy + cy;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      let g = 128;
      if (x0 >= 0 && y0 >= 0 && x0 < w - 1 && y0 < h - 1) {
        const fx = sx - x0;
        const fy = sy - y0;
        const i = y0 * w + x0;
        g = (grey[i] * (1 - fx) + grey[i + 1] * fx) * (1 - fy) + (grey[i + w] * (1 - fx) + grey[i + w + 1] * fx) * fy;
      }
      out[o] = out[o + 1] = out[o + 2] = g;
      out[o + 3] = 255;
    }
  }
  return typeof ImageData === 'undefined'
    ? ({ data: out, width: w, height: h, colorSpace: 'srgb' } as ImageData)
    : new ImageData(out, w, h);
}

/** Where this site serves the decoder for the installed package version. */
export function decoderUrl(version: string, file: string): string {
  return `/vendor/zxing-wasm/${version}/${file}`;
}

function loadReader(): Promise<Reader | null> {
  if (!loading && Date.now() >= retryLoadAt) {
    loading = import('zxing-wasm/reader')
      .then(async (reader) => {
        try {
          await reader.prepareZXingModule({
            overrides: {
              locateFile: (path: string, prefix: string) =>
                path.endsWith('.wasm') ? decoderUrl(reader.ZXING_WASM_VERSION, path) : prefix + path,
            },
            fireImmediately: true,
          });
        } catch (err) {
          reader.purgeZXingModule(); // or the failed start would be handed back on every retry
          throw err;
        }
        return reader;
      })
      .catch((err) => {
        loading = null;
        retryLoadAt = Date.now() + RETRY_LOAD_MS;
        console.warn('The licence barcode reader could not start; IDs will be checked by eye.', err);
        return null;
      });
  }
  return loading ?? Promise.resolve(null);
}

/**
 * A picture file (a phone photo of the back of a licence) as pixels for the decoder, its longest edge
 * at most `maxEdge`: a 12-megapixel photo is slow to search and no easier to read. Null when this
 * browser cannot open it (HEIC outside Safari, say).
 */
export async function imageFileToPixels(file: Blob, maxEdge = 2400): Promise<ImageData | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return null;
  }
}

/** Starts fetching the decoder (about 1 MB) before the camera opens, so the first frame is not kept waiting. */
export function preloadLicenceReader(): void {
  if (typeof window !== 'undefined' && typeof WebAssembly !== 'undefined') void loadReader();
}

/**
 * The licence in this camera frame, or null: no barcode, not a licence, or no decoder on this browser.
 * Each call tries the frame as it is and one turned copy (see STRAIGHTEN_DEGREES): call it on every frame.
 */
export async function readLicenceFrame(frame: ImageData): Promise<LicenceRead | null>;
export async function readLicenceFrame<T>(frame: ImageData, parse: LicenceParser<T>): Promise<T | null>;
export async function readLicenceFrame<T>(
  frame: ImageData,
  parse: LicenceParser<T> = parseLicenceBarcode as unknown as LicenceParser<T>,
): Promise<T | null> {
  return decode(async (reader) => {
    const found = await findLicence(reader, frame, parse);
    if (found) return found;
    const turn = STRAIGHTEN_DEGREES[nextTurn++ % STRAIGHTEN_DEGREES.length];
    return findLicence(reader, rotateFrame(frame, turn), parse);
  });
}

/** The licence in one still picture (a photo file), trying it as it is and at every turn. */
export async function readLicenceImage<T>(image: ImageData, parse: LicenceParser<T>): Promise<T | null> {
  return decode(async (reader) => {
    const found = await findLicence(reader, image, parse);
    if (found) return found;
    for (const turn of STRAIGHTEN_DEGREES) {
      const straightened = await findLicence(reader, rotateFrame(image, turn), parse);
      if (straightened) return straightened;
    }
    return null;
  });
}

/** Runs `work` with the decoder; null when there is none, and a decoder that keeps throwing is set aside. */
async function decode<T>(work: (reader: Reader) => Promise<T | null>): Promise<T | null> {
  if (failures >= MAX_FAILURES || typeof WebAssembly === 'undefined') return null;
  const reader = await loadReader();
  if (!reader) return null;
  try {
    const result = await work(reader);
    failures = 0;
    return result;
  } catch (err) {
    failures += 1;
    if (failures === MAX_FAILURES) console.warn('The licence barcode reader keeps failing; IDs will be checked by eye.', err);
    return null;
  }
}

/** The first licence barcode the decoder finds in this image, parsed (by default, as the ID check's read). */
export async function findLicence(reader: Pick<Reader, 'readBarcodes'>, image: ImageData): Promise<LicenceRead | null>;
export async function findLicence<T>(reader: Pick<Reader, 'readBarcodes'>, image: ImageData, parse: LicenceParser<T>): Promise<T | null>;
export async function findLicence<T>(
  reader: Pick<Reader, 'readBarcodes'>,
  image: ImageData,
  parse: LicenceParser<T> = parseLicenceBarcode as unknown as LicenceParser<T>,
): Promise<T | null> {
  const results = await reader.readBarcodes(image, {
    formats: ['PDF417'],
    tryHarder: true,
    tryRotate: true,
    maxNumberOfSymbols: 1,
    textMode: 'Plain',
  });
  for (const result of results) {
    if (!result.isValid) continue;
    const parsed = parse(result.text);
    if (parsed) return parsed;
  }
  return null;
}
