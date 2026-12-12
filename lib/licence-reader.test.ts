import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ZXING_WASM_SHA256, ZXING_WASM_VERSION } from 'zxing-wasm/reader';
import { parseLicenceDetails, type LicenceRead } from './licence-barcode';
import { decoderUrl, findLicence, rotateFrame, STRAIGHTEN_DEGREES } from './licence-reader';

describe('the decoder this site serves', () => {
  it('is the exact file the installed zxing-wasm expects (re-copy it after upgrading the package)', () => {
    const served = path.join(__dirname, '../public', decoderUrl(ZXING_WASM_VERSION, 'zxing_reader.wasm'));
    expect(existsSync(served), `missing ${served}: copy node_modules/zxing-wasm/dist/reader/zxing_reader.wasm there`).toBe(true);
    const sha256 = createHash('sha256').update(readFileSync(served)).digest('hex');
    expect(sha256).toBe(ZXING_WASM_SHA256);
  });

  it('lives under this site, never a CDN', () => {
    expect(decoderUrl('3.1.9', 'zxing_reader.wasm')).toBe('/vendor/zxing-wasm/3.1.9/zxing_reader.wasm');
  });
});

function pixels(width: number, height: number, grey: (x: number, y: number) => number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = grey(x, y);
    data[i + 3] = 255;
  }
  return { data, width, height, colorSpace: 'srgb' } as ImageData;
}
const greyAt = (img: ImageData, x: number, y: number) => img.data[(y * img.width + x) * 4];

describe('rotateFrame', () => {
  it('keeps the picture at 0 degrees and turns it upside down at 180', () => {
    const img = pixels(5, 3, (x, y) => 10 * x + 60 * y);
    const same = rotateFrame(img, 0);
    const flipped = rotateFrame(img, 180);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 4; x++) {
      expect(greyAt(same, x, y)).toBe(greyAt(img, x, y));
    }
    expect(greyAt(flipped, 1, 1)).toBeCloseTo(greyAt(img, 3, 1), -1);
    expect(greyAt(flipped, 3, 1)).toBeCloseTo(greyAt(img, 1, 1), -1);
  });
});

describe('a licence held at an angle', () => {
  it('is missed as the camera sees it, and found once the frame is straightened', async () => {
    const full = await import('zxing-wasm/full');
    const wasm = readFileSync(path.resolve(__dirname, '../node_modules/zxing-wasm/dist/full/zxing_full.wasm'));
    await full.prepareZXingModule({
      overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer },
      fireImmediately: true,
    });
    const text = '@\n\x1e\rANSI 636000090002DL00410278ZV03190008DLDAQT64235789\nDCSSHARMA\nDACRAHUL\n' +
      'DBB05011990\nDBA05012030\nDAG123 MAIN STREET\nDAIRICHMOND\nDAJVA\nDAK232690000  \nDCGUSA\r';
    const symbol = (await full.writeBarcode(text, { format: 'PDF417', scale: 1 })).symbol!;
    // A white card under the camera, turned 11 degrees, the barcode 3 pixels a module, sampled 2x2 per pixel like a lens.
    const W = 760, H = 420, scale = 3, t = (11 * Math.PI) / 180, cos = Math.cos(t), sin = Math.sin(t);
    const cardW = (symbol.width * scale) / 0.86, cardH = (cardW * 54) / 85.6;
    const tilted = pixels(W, H, (x, y) => {
      let sum = 0;
      for (const oy of [-0.25, 0.25]) for (const ox of [-0.25, 0.25]) {
        const dx = x + ox - W / 2, dy = y + oy - H / 2;
        const u = cos * dx + sin * dy, v = -sin * dx + cos * dy;
        let g = 70;
        if (Math.abs(u) < cardW / 2 && Math.abs(v) < cardH / 2) {
          g = 228;
          const bx = Math.floor((u + (symbol.width * scale) / 2) / scale), by = Math.floor((v + (symbol.height * scale) / 2) / scale);
          if (bx >= 0 && by >= 0 && bx < symbol.width && by < symbol.height && symbol.data[by * symbol.width + bx] < 128) g = 25;
        }
        sum += g;
      }
      return sum / 4;
    });

    expect(await findLicence(full, tilted)).toBeNull();
    const found: (LicenceRead | null)[] = [];
    for (const turn of STRAIGHTEN_DEGREES) found.push(await findLicence(full, rotateFrame(tilted, turn)));
    expect(found.find(Boolean)).toMatchObject({ firstName: 'RAHUL', lastName: 'SHARMA', idLast4: '5789', issuer: 'VA' });

    // The desk's patient form reads the same barcode for the full name and address.
    const turn = STRAIGHTEN_DEGREES[found.findIndex(Boolean)];
    expect(await findLicence(full, rotateFrame(tilted, turn), parseLicenceDetails)).toMatchObject({
      fullName: 'Rahul Sharma', address: '123 Main Street, Richmond, VA 23269', read: { birthDate: '1990-05-01' },
    });
  }, 30_000);
});
