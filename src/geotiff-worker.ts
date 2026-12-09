/// <reference lib="webworker" />
import { addDecoder, getDecoder } from 'geotiff';
import { serveGeoTiffPool } from './geotiffworker.js';

// Worker entry for geotiff.js's own `Pool`: geotiff's decoders plus JPEG 2000, from the
// application's geotiff copy. Create it through `geotiffWorkerFactory` to pass options.
serveGeoTiffPool(self as unknown as DedicatedWorkerGlobalScope, { addDecoder, getDecoder });
