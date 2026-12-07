import * as geotiff2 from 'geotiff';
import * as geotiff3 from 'geotiff3';
import { beforeEach, describe, expect, it } from 'vitest';
import { registerJpeg2000, type AddDecoder, type ByteOrder } from '../src/index.js';
import { H, W, fixture, maxDiff, truthRgb8, truthU16 } from './helpers.js';

interface GeoTiffModule {
  addDecoder: unknown;
  fromArrayBuffer(buffer: ArrayBuffer): Promise<{
    getImage(): Promise<{ readRasters(options?: { interleave?: boolean }): Promise<ArrayLike<number> & ArrayLike<ArrayLike<number>>> }>;
  }>;
}

const versions: [string, GeoTiffModule][] = [
  ['geotiff 2.1.3', geotiff2 as unknown as GeoTiffModule],
  ['geotiff 3.0.5', geotiff3 as unknown as GeoTiffModule],
];

describe.each(versions)('%s', (_name, geotiff) => {
  const register = (byteOrder: ByteOrder = 'little') =>
    registerJpeg2000(geotiff.addDecoder as AddDecoder, { byteOrder });

  async function band(name: string): Promise<ArrayLike<number>> {
    const tiff = await geotiff.fromArrayBuffer(fixture(name));
    const image = await tiff.getImage();
    const [samples] = await image.readRasters();
    return samples;
  }

  beforeEach(() => register());

  it('reads a little-endian 16-bit TIFF exactly', async () => {
    expect(maxDiff(await band('u16-le.tif'), truthU16())).toBe(0);
  });

  it('reads tiles stored as JP2 files rather than bare codestreams', async () => {
    expect(maxDiff(await band('u16-le-jp2.tif'), truthU16())).toBe(0);
  });

  it('pads edge tiles that were encoded at their cropped size', async () => {
    expect(maxDiff(await band('u16-le-cropped-edges.tif'), truthU16())).toBe(0);
  });

  it('reads interleaved RGB', async () => {
    const tiff = await geotiff.fromArrayBuffer(fixture('rgb8-le.tif'));
    const image = await tiff.getImage();
    const rgb = await image.readRasters({ interleave: true });
    expect(rgb.length).toBe(W * H * 3);
    expect(maxDiff(rgb, truthRgb8())).toBe(0);
  });

  it('needs byteOrder "big" for a big-endian TIFF whose codestreams hold the sample values', async () => {
    expect(maxDiff(await band('u16-be.tif'), truthU16())).toBeGreaterThan(0);
    register('big');
    expect(maxDiff(await band('u16-be.tif'), truthU16())).toBe(0);
  });

  it('reads big-endian TIFFs from tifffile, which stores byte-swapped samples, with the default', async () => {
    expect(maxDiff(await band('u16-be-tifffile.tif'), truthU16())).toBe(0);
  });
});
