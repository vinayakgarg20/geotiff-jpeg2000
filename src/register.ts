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
  const { compressions = [34712], ...decoderOptions } = options;
  const Decoder = createJpeg2000Decoder(decoderOptions);
  // preferWorker=false (geotiff 3.x): geotiff's own pool workers never see this registration,
  // so decode where geotiff calls from and let `options.pool` move the work off-thread.
  addDecoder(compressions, async () => Decoder, undefined, false);
}
