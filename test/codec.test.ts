import { describe, expect, it } from 'vitest';
import { createCodec } from '../src/index.js';
import { H, W, fixture, maxDiff, truthRgb8, truthU16 } from './helpers.js';

describe('createCodec', () => {
  const codec = createCodec();

  it('decodes a lossless 16-bit codestream exactly', async () => {
    const image = await codec.decode(new Uint8Array(fixture('u16-lossless.j2k')));
    expect(image).toMatchObject({ width: W, height: H, bitsPerSample: 16, componentCount: 1, isSigned: false });
    const samples = new Uint16Array(image.data.buffer, image.data.byteOffset, image.data.byteLength / 2);
    expect(maxDiff(samples, truthU16())).toBe(0);
  });

  it('interleaves the components of an RGB codestream', async () => {
    const image = await codec.decode(new Uint8Array(fixture('rgb8-lossless.j2k')));
    expect(image).toMatchObject({ width: W, height: H, bitsPerSample: 8, componentCount: 3 });
    expect(maxDiff(image.data, truthRgb8())).toBe(0);
  });

  it('decodes an irreversible (lossy) codestream', async () => {
    const image = await codec.decode(new Uint8Array(fixture('u16-lossy.j2k')));
    expect(image).toMatchObject({ width: W, height: H, bitsPerSample: 16, componentCount: 1 });
    expect(image.data.byteLength).toBe(W * H * 2);
  });

  it('rejects malformed input with the reason OpenJPEG gives, and keeps working', async () => {
    const good = new Uint8Array(fixture('u16-lossless.j2k'));
    await expect(codec.decode(good.slice(0, 4000))).rejects.toThrow(/JPEG 2000 decode failed: .*tile/);
    await expect(codec.decode(new Uint8Array(500).fill(7))).rejects.toThrow(/JPEG 2000 decode failed/);
    await expect(codec.decode(new Uint8Array(0))).rejects.toThrow('empty input');
    const image = await codec.decode(good);
    expect(image.width).toBe(W);
  });
});
