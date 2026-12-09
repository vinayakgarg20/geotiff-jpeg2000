/** One decoded JPEG 2000 image or tile. */
export interface DecodedImage {
  /** Samples, interleaved per pixel when there are several components. */
  data: Uint8Array;
  width: number;
  height: number;
  /** Precision in the codestream; 9–16 bit samples come back in 16-bit containers. */
  bitsPerSample: number;
  componentCount: number;
  isSigned: boolean;
}

export interface CodecOptions {
  /**
   * Where the OpenJPEG `.wasm` file is served from. Needed in bundled browser builds, where
   * the Emscripten loader cannot find the file next to itself, e.g. with Vite:
   * `import wasmUrl from '@cornerstonejs/codec-openjpeg/decodewasm?url'`.
   */
  wasmUrl?: string | URL;
}

/** Something that decodes codestreams off the calling thread. See `createDecoderPool`. */
export interface DecoderPool {
  /** `bytes` is transferred to a worker, so it is unusable (detached) afterwards. */
  decode(bytes: ArrayBuffer): Promise<DecodedImage>;
  destroy(): void;
}

/**
 * Byte order to write multi-byte samples in. geotiff.js reads decoded tiles with the TIFF
 * file's byte order but does not tell decoders what it is, so set this to match your files.
 */
export type ByteOrder = 'little' | 'big';

export interface DecoderOptions extends CodecOptions {
  /** Decode in these workers instead of on the thread geotiff.js calls from. */
  pool?: DecoderPool;
  /** Defaults to `'little'`. */
  byteOrder?: ByteOrder;
}

export interface RegisterOptions extends DecoderOptions {
  /** TIFF compression codes to register for. Defaults to `[33005, 34712]` (Aperio RGB, generic). */
  compressions?: number[];
  /**
   * geotiff.js 3.x only: let geotiff's own `Pool` decode these tiles. Its workers must run
   * `geotiff-jpeg2000/geotiff-worker`. Defaults to `false`.
   */
  preferWorker?: boolean;
}
