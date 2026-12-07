import { createCodec } from './codec.js';
import type { ByteOrder, DecodedImage, DecoderOptions } from './types.js';

/** The tile geometry geotiff.js expects a decoded block to fill. */
interface BlockShape {
  width: number;
  height: number;
  bytesPerSample: number;
  samplesPerBlock: number;
  predictor: number;
}

/** geotiff 2.x passes the IFD's tag values; geotiff 3.x passes these named parameters. */
interface V2FileDirectory {
  TileWidth?: number;
  TileLength?: number;
  ImageWidth: number;
  RowsPerStrip?: number;
  ImageLength: number;
  BitsPerSample: ArrayLike<number> | number;
  SamplesPerPixel?: number;
  PlanarConfiguration?: number;
  Predictor?: number;
}
interface V3Parameters {
  tileWidth: number;
  tileHeight: number;
  bitsPerSample: ArrayLike<number> | number;
  samplesPerPixel?: number;
  planarConfiguration: number;
  predictor: number;
}

function firstValue(value: ArrayLike<number> | number): number {
  return typeof value === 'number' ? value : value[0];
}

/** BitsPerSample has one entry per sample, so its length is the samples per pixel. */
function sampleCount(bitsPerSample: ArrayLike<number> | number, declared?: number): number {
  return declared ?? (typeof bitsPerSample === 'number' ? 1 : bitsPerSample.length);
}

function isV3Parameters(value: unknown): value is V3Parameters {
  return typeof value === 'object' && value !== null && 'tileWidth' in value;
}

function blockShape(source: V2FileDirectory | V3Parameters): BlockShape {
  if (isV3Parameters(source)) {
    const bits = firstValue(source.bitsPerSample);
    const separate = source.planarConfiguration === 2;
    return {
      width: source.tileWidth,
      height: source.tileHeight,
      bytesPerSample: Math.ceil(bits / 8),
      samplesPerBlock: separate ? 1 : sampleCount(source.bitsPerSample, source.samplesPerPixel),
      predictor: source.predictor,
    };
  }
  const tiled = source.TileWidth !== undefined;
  const separate = source.PlanarConfiguration === 2;
  return {
    width: tiled ? (source.TileWidth as number) : source.ImageWidth,
    height: tiled ? (source.TileLength as number) : (source.RowsPerStrip ?? source.ImageLength),
    bytesPerSample: Math.ceil(firstValue(source.BitsPerSample) / 8),
    samplesPerBlock: separate ? 1 : sampleCount(source.BitsPerSample, source.SamplesPerPixel),
    predictor: source.Predictor ?? 1,
  };
}

/**
 * Lays the decoded samples out the way geotiff.js reads a block: `shape.width x shape.height`
 * pixels in the requested byte order. Writers usually encode edge tiles at full tile size, but
 * some encode only the part inside the image; those get zero-padded here.
 */
export function toBlock(image: DecodedImage, shape: BlockShape, byteOrder: ByteOrder): ArrayBuffer {
  const containerBytes = image.bitsPerSample > 8 ? 2 : 1;
  if (containerBytes !== shape.bytesPerSample) {
    throw new Error(
      `JPEG 2000 tile has ${image.bitsPerSample}-bit samples but the TIFF declares ` +
        `${shape.bytesPerSample * 8}-bit; only 8- and 16-bit TIFF samples are supported`,
    );
  }
  if (image.componentCount !== shape.samplesPerBlock) {
    throw new Error(
      `JPEG 2000 tile has ${image.componentCount} components, expected ${shape.samplesPerBlock}`,
    );
  }
  if (shape.predictor !== 1) {
    throw new Error(`TIFF predictor ${shape.predictor} is not valid with JPEG 2000 compression`);
  }
  if (image.width > shape.width || image.height > shape.height) {
    throw new Error(
      `JPEG 2000 tile is ${image.width}x${image.height}, larger than the TIFF tile ` +
        `${shape.width}x${shape.height}`,
    );
  }

  const pixelBytes = containerBytes * image.componentCount;
  let out = image.data;
  if (image.width !== shape.width || image.height !== shape.height) {
    out = new Uint8Array(shape.width * shape.height * pixelBytes);
    const rowBytes = image.width * pixelBytes;
    for (let y = 0; y < image.height; y++) {
      out.set(image.data.subarray(y * rowBytes, (y + 1) * rowBytes), y * shape.width * pixelBytes);
    }
  }
  // The codec writes samples little-endian (WebAssembly memory order).
  if (containerBytes === 2 && byteOrder === 'big') {
    for (let i = 0; i + 1 < out.length; i += 2) {
      const low = out[i];
      out[i] = out[i + 1];
      out[i + 1] = low;
    }
  }
  return out.buffer.byteLength === out.byteLength
    ? (out.buffer as ArrayBuffer)
    : (out.slice().buffer as ArrayBuffer);
}

/** The class shape geotiff.js instantiates for a registered compression. */
export interface Jpeg2000DecoderClass {
  new (parameters: unknown): {
    decode(fileDirectoryOrBuffer: unknown, buffer?: ArrayBuffer): Promise<ArrayBuffer>;
  };
}

/**
 * Builds a decoder class for geotiff.js 2.x and 3.x. It does not extend geotiff's BaseDecoder,
 * so it works with whichever geotiff copy the application has: geotiff only calls `new` and
 * `decode` on it. geotiff 2.x calls `decode(fileDirectory, buffer)`, 3.x calls `decode(buffer)`.
 */
export function createJpeg2000Decoder(options: DecoderOptions = {}): Jpeg2000DecoderClass {
  const { pool, byteOrder = 'little' } = options;
  const codec = pool ? undefined : createCodec(options);

  return class Jpeg2000Decoder {
    private readonly parameters: unknown;

    constructor(parameters: unknown) {
      this.parameters = parameters;
    }

    async decode(fileDirectoryOrBuffer: unknown, buffer?: ArrayBuffer): Promise<ArrayBuffer> {
      const isV2Call = buffer !== undefined;
      const bytes = (isV2Call ? buffer : fileDirectoryOrBuffer) as ArrayBuffer;
      const shape = blockShape((isV2Call ? fileDirectoryOrBuffer : this.parameters) as V2FileDirectory);
      const image = pool
        ? // geotiff may still hold this buffer, so the pool gets a copy it can transfer.
          await pool.decode(bytes.slice(0))
        : await (codec as NonNullable<typeof codec>).decode(new Uint8Array(bytes));
      return toBlock(image, shape, byteOrder);
    }
  };
}
