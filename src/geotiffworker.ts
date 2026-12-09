import { registerJpeg2000, type AddDecoder } from './register.js';
import type { RegisterOptions } from './types.js';

/** Options for the decoder inside a geotiff.js `Pool` worker. */
export type GeoTiffWorkerOptions = Omit<RegisterOptions, 'pool' | 'preferWorker' | 'wasmUrl'> & {
  wasmUrl?: string | URL;
};

/** Sent once, before geotiff.js posts any tile. Not answered. */
export interface GeoTiffWorkerInit {
  type: 'geotiff-jpeg2000:init';
  options: Omit<GeoTiffWorkerOptions, 'wasmUrl'> & { wasmUrl?: string };
}

/** The parts of geotiff.js the worker needs; both 2.x and 3.x have them. */
export interface GeoTiffRegistry {
  addDecoder: AddDecoder;
  getDecoder(...args: unknown[]): Promise<{ decode(...args: unknown[]): Promise<ArrayBuffer> }>;
}

/**
 * Wraps a `createWorker` for geotiff.js's `Pool` so each worker is set up with these options
 * before its first tile:
 *
 *   new Pool(undefined, geotiffWorkerFactory(() => new GeoTiffWorker(), { wasmUrl }));
 */
export function geotiffWorkerFactory(
  createWorker: () => Worker,
  options: GeoTiffWorkerOptions = {},
): () => Worker {
  const { wasmUrl, ...rest } = options;
  const init: GeoTiffWorkerInit = {
    type: 'geotiff-jpeg2000:init',
    options: { ...rest, wasmUrl: wasmUrl === undefined ? undefined : String(wasmUrl) },
  };
  return () => {
    const worker = createWorker();
    // Messages are delivered in order, so this lands before geotiff's first tile.
    worker.postMessage(init);
    return worker;
  };
}

function isInit(data: unknown): data is GeoTiffWorkerInit {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { type?: unknown }).type === 'geotiff-jpeg2000:init'
  );
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Answers geotiff.js `Pool` jobs, with JPEG 2000 registered next to geotiff's own decoders.
 * Handles both message formats: 2.x sends `{ id, fileDirectory, buffer }`, 3.x sends
 * `{ compression, decoderParameters, buffer, ...extra }`.
 */
export function serveGeoTiffPool(scope: DedicatedWorkerGlobalScope, geotiff: GeoTiffRegistry): void {
  let registered = false;
  const register = (options: GeoTiffWorkerInit['options'] = {}) => {
    registerJpeg2000(geotiff.addDecoder, options);
    registered = true;
  };

  scope.addEventListener('message', async (event: MessageEvent) => {
    const data = event.data;
    if (isInit(data)) {
      register(data.options);
      return;
    }
    if (!registered) {
      register();
    }

    if ('fileDirectory' in data) {
      const { id, fileDirectory, buffer } = data;
      try {
        const decoder = await geotiff.getDecoder(fileDirectory);
        const decoded = await decoder.decode(fileDirectory, buffer);
        scope.postMessage({ decoded, id }, [decoded]);
      } catch (error) {
        // geotiff 2.x waits forever for an answer and has no error field: answer with nothing,
        // which makes that readRasters call reject, and report the reason separately.
        scope.postMessage({ decoded: undefined, id });
        scope.reportError?.(error);
      }
      return;
    }

    const { compression, decoderParameters, buffer, ...extra } = data;
    try {
      const decoder = await geotiff.getDecoder(compression, decoderParameters);
      const decoded = await decoder.decode(buffer);
      scope.postMessage({ decoded, ...extra }, [decoded]);
    } catch (error) {
      scope.postMessage({ error: message(error), ...extra });
    }
  });
}
