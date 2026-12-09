import * as geotiff2 from 'geotiff';
import * as geotiff3 from 'geotiff3';
import Worker from 'web-worker';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { geotiffWorkerFactory, registerJpeg2000, serveGeoTiffPool, type AddDecoder } from '../src/index.js';
import { fixture, maxDiff, truthU16 } from './helpers.js';

interface Pool {
  destroy(): void;
}

// The worker runs the built file, so `npm test` builds first. It imports `geotiff`, which
// resolves to the 2.1.3 dev dependency.
const createWorker = () =>
  new Worker(new URL('../dist/geotiff-worker.js', import.meta.url), {
    type: 'module',
  }) as unknown as globalThis.Worker;

async function band(geotiff: typeof geotiff2, file: ArrayBuffer, pool: Pool): Promise<ArrayLike<number>> {
  const image = await (await geotiff.fromArrayBuffer(file)).getImage();
  const [samples] = await image.readRasters({ pool: pool as geotiff2.Pool });
  return samples as ArrayLike<number>;
}

/** u16-le.tif with every byte of its first tile overwritten. */
async function corruptFirstTile(): Promise<ArrayBuffer> {
  const file = fixture('u16-le.tif');
  const image = await (await geotiff2.fromArrayBuffer(file)).getImage();
  const { TileOffsets, TileByteCounts } = image.fileDirectory;
  new Uint8Array(file, TileOffsets[0], TileByteCounts[0]).fill(1);
  return file;
}

describe('geotiff-worker with geotiff 2.x Pool', () => {
  let pool: Pool | undefined;
  afterEach(() => pool?.destroy());

  it('decodes JPEG 2000 tiles in geotiff workers', async () => {
    pool = new geotiff2.Pool(2, geotiffWorkerFactory(createWorker));
    expect(maxDiff(await band(geotiff2, fixture('u16-le.tif'), pool), truthU16())).toBe(0);
  });

  it('still decodes the compressions geotiff ships with', async () => {
    // geotiff's writer stores 8-bit, uncompressed strips.
    const truth = Uint8Array.from({ length: 300 * 200 }, (_, i) => (i * 7) % 256);
    const file = await geotiff2.writeArrayBuffer(truth, { width: 300, height: 200 });
    pool = new geotiff2.Pool(1, geotiffWorkerFactory(createWorker));
    expect(maxDiff(await band(geotiff2, file, pool), truth)).toBe(0);
  });

  it('applies the options passed to the factory', async () => {
    pool = new geotiff2.Pool(1, geotiffWorkerFactory(createWorker, { byteOrder: 'big' }));
    expect(maxDiff(await band(geotiff2, fixture('u16-be.tif'), pool), truthU16())).toBe(0);
  });

  it('rejects a bad tile instead of waiting forever, and keeps serving', async () => {
    pool = new geotiff2.Pool(1, geotiffWorkerFactory(createWorker));
    await expect(band(geotiff2, await corruptFirstTile(), pool)).rejects.toThrow();
    expect(maxDiff(await band(geotiff2, fixture('u16-le.tif'), pool), truthU16())).toBe(0);
  });
});

let jobsSeen = 0;

/** A geotiff 3.x worker running in this thread, connected to the pool by a MessageChannel. */
function inProcessWorker(): globalThis.Worker {
  const { port1, port2 } = new MessageChannel();
  port1.start();
  port2.start();
  port2.addEventListener('message', () => jobsSeen++);
  serveGeoTiffPool(port2 as unknown as DedicatedWorkerGlobalScope, {
    addDecoder: geotiff3.addDecoder as AddDecoder,
    getDecoder: geotiff3.getDecoder as never,
  });
  return Object.assign(port1, { terminate: () => port1.close() }) as unknown as globalThis.Worker;
}

describe('geotiff-worker with geotiff 3.x Pool', () => {
  let pool: Pool | undefined;
  beforeEach(() => {
    jobsSeen = 0;
  });
  afterEach(() => pool?.destroy());

  it('decodes JPEG 2000 tiles that geotiff hands to its Pool', async () => {
    registerJpeg2000(geotiff3.addDecoder as AddDecoder, { preferWorker: true });
    pool = new geotiff3.Pool(2, inProcessWorker);
    const image = await (await geotiff3.fromArrayBuffer(fixture('u16-le.tif'))).getImage();
    const [samples] = await image.readRasters({ pool: pool as geotiff3.Pool });
    expect(maxDiff(samples as ArrayLike<number>, truthU16())).toBe(0);
    expect(jobsSeen).toBeGreaterThan(0);
  });

  it('rejects a bad tile with the decoder error', async () => {
    registerJpeg2000(geotiff3.addDecoder as AddDecoder, { preferWorker: true });
    pool = new geotiff3.Pool(1, inProcessWorker);
    const image = await (await geotiff3.fromArrayBuffer(await corruptFirstTile())).getImage();
    await expect(image.readRasters({ pool: pool as geotiff3.Pool })).rejects.toThrow(/JPEG 2000/);
  });
});
