import type { OpenJpegModule } from '@cornerstonejs/codec-openjpeg/decodewasmjs';
import type { CodecOptions, DecodedImage } from './types.js';

export interface Codec {
  decode(bytes: Uint8Array): Promise<DecodedImage>;
}

/**
 * Creates a decoder around one OpenJPEG module. The WebAssembly is fetched and compiled on
 * the first decode, so registering the codec costs nothing until a JPEG 2000 tile shows up.
 */
export function createCodec(options: CodecOptions = {}): Codec {
  let module: Promise<OpenJpegModule> | undefined;
  // OpenJPEG reports problems through log lines rather than return values. Keep the lines
  // of the current decode so a failure can say what went wrong, and keep them out of the console.
  const errors: string[] = [];

  const load = (): Promise<OpenJpegModule> => {
    if (!module) {
      const { wasmUrl } = options;
      module = import('@cornerstonejs/codec-openjpeg/decodewasmjs').then(({ default: create }) =>
        create({
          // The build sends OpenJPEG's info and error callbacks to stdout and stderr alike.
          print: (line) => {
            errors.push(line);
          },
          printErr: (line) => {
            errors.push(line);
          },
          ...(wasmUrl
            ? { locateFile: (path: string) => (path.endsWith('.wasm') ? String(wasmUrl) : path) }
            : {}),
        }),
      );
      // A failed load (bad wasmUrl, offline) should be retried on the next tile, not cached.
      module.catch(() => {
        module = undefined;
      });
    }
    return module;
  };

  return {
    async decode(bytes) {
      if (bytes.byteLength === 0) {
        throw new Error('JPEG 2000 decode failed: empty input');
      }
      const { J2KDecoder } = await load();
      const decoder = new J2KDecoder();
      errors.length = 0;
      try {
        decoder.getEncodedBuffer(bytes.byteLength).set(bytes);
        try {
          decoder.decode();
        } catch (thrown) {
          // A C++ exception reaches JS as a bare pointer (a number), not an Error.
          throw new Error(`JPEG 2000 decode failed: ${describe(thrown, errors)}`);
        }
        const { width, height, bitsPerSample, componentCount, isSigned } = decoder.getFrameInfo();
        // On a malformed codestream OpenJPEG logs an error and returns an empty frame.
        if (width === 0 || height === 0) {
          throw new Error(`JPEG 2000 decode failed: ${describe(undefined, errors)}`);
        }
        // getDecodedBuffer is a view into wasm memory: copy it out before the decoder is freed.
        const data = decoder.getDecodedBuffer().slice();
        return { data, width, height, bitsPerSample, componentCount, isSigned };
      } finally {
        decoder.delete();
      }
    },
  };
}

function describe(thrown: unknown, errors: string[]): string {
  const logged = errors
    .filter((line) => line.startsWith('[ERROR]'))
    .map((line) => line.replace('[ERROR] ', '').trim());
  if (logged.length > 0) {
    return logged.join('; ');
  }
  return thrown instanceof Error ? thrown.message : 'not a valid JPEG 2000 codestream';
}
