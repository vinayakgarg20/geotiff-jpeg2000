import { createJpeg2000Decoder, type Jpeg2000DecoderClass } from './decoder.js';
import type { RegisterOptions } from './types.js';

/** geotiff's `addDecoder`; 2.x takes the first two arguments, 3.x all four. */
export type AddDecoder = (
  cases: number | number[],
  importFn: () => Promise<Jpeg2000DecoderClass>,
  decoderParameterFn?: undefined,
  preferWorker?: boolean,
) => void;

/**
 * Registers the JPEG 2000 decoder with the application's own geotiff.js:
 *
 *   import { addDecoder } from 'geotiff';
 *   registerJpeg2000(addDecoder);
 *
 * Passing `addDecoder` in, rather than importing geotiff here, keeps the registration on the
 * same geotiff copy that reads the files.
 */
export function registerJpeg2000(addDecoder: AddDecoder, options: RegisterOptions = {}): void {
  const { compressions = [33005, 34712], preferWorker = false, ...decoderOptions } = options;
  const Decoder = createJpeg2000Decoder(decoderOptions);
  // geotiff 3.x only. By default geotiff's own pool workers don't know this decoder, so it runs
  // where geotiff calls from and `options.pool` moves the work off-thread. With preferWorker,
  // 3.x hands the tiles to its Pool, whose workers must run `geotiff-jpeg2000/geotiff-worker`.
  addDecoder(compressions, async () => Decoder, undefined, preferWorker);
}
