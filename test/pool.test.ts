import * as geotiff from 'geotiff';
import Worker from 'web-worker';
import { afterEach, describe, expect, it } from 'vitest';
import { createCodec, createDecoderPool, registerJpeg2000, type AddDecoder, type DecoderPool } from '../src/index.js';
import { fixture, maxDiff, truthU16 } from './helpers.js';

// The worker runs the built file, so `npm test` builds first.
const createWorker = () =>
  new Worker(new URL('../dist/worker.js', import.meta.url), { type: 'module' }) as unknown as globalThis.Worker;

describe('createDecoderPool', () => {
  let pool: DecoderPool | undefined;
  afterEach(() => pool?.destroy());

  it('decodes in workers with the same result as the codec', async () => {
    pool = createDecoderPool({ createWorker, size: 2 });
    const bytes = fixture('u16-lossless.j2k');
    const inline = await createCodec().decode(new Uint8Array(bytes));
    const results = await Promise.all(Array.from({ length: 6 }, () => pool!.decode(bytes.slice(0))));
    for (const image of results) {
      expect(image.width).toBe(inline.width);
      expect(maxDiff(image.data, inline.data)).toBe(0);
    }
  });

  it('rejects a bad codestream and keeps serving later jobs', async () => {
    pool = createDecoderPool({ createWorker, size: 1 });
    await expect(pool.decode(new Uint8Array(300).fill(1).buffer)).rejects.toThrow(/JPEG 2000 decode failed/);
    const image = await pool.decode(fixture('u16-lossless.j2k'));
    expect(image.width).toBe(300);
  });

  it('rejects jobs after destroy', async () => {
    pool = createDecoderPool({ createWorker, size: 1 });
    pool.destroy();
    await expect(pool.decode(fixture('u16-lossless.j2k'))).rejects.toThrow('destroyed');
  });

  it('backs a geotiff read', async () => {
    pool = createDecoderPool({ createWorker, size: 2 });
    registerJpeg2000(geotiff.addDecoder as AddDecoder, { pool });
    const tiff = await geotiff.fromArrayBuffer(fixture('u16-le.tif'));
    const [samples] = await (await tiff.getImage()).readRasters();
    expect(maxDiff(samples as ArrayLike<number>, truthU16())).toBe(0);
  });
});
