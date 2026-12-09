# geotiff-jpeg2000

[![npm](https://img.shields.io/npm/v/geotiff-jpeg2000)](https://www.npmjs.com/package/geotiff-jpeg2000) [![CI](https://github.com/vinayakgarg20/geotiff-jpeg2000/actions/workflows/ci.yml/badge.svg)](https://github.com/vinayakgarg20/geotiff-jpeg2000/actions/workflows/ci.yml)

**[Live demo](https://vinayakgarg20.github.io/geotiff-jpeg2000/)**: an Aperio JPEG 2000 slide in OpenSeadragon, or open your own file (it stays in your browser).

JPEG 2000 decoding for [geotiff.js](https://github.com/geotiffjs/geotiff.js), so TIFFs with JPEG 2000 tiles can be read in the browser without converting them first. Two common examples are 10x Genomics Xenium morphology images (compression 34712) and Aperio SVS slides saved as JPEG 2000 (33005). Bio-Formats can also write JPEG 2000 OME-TIFFs.

Decoding is done by [OpenJPEG](https://github.com/uclouvain/openjpeg) compiled to WebAssembly, from [`@cornerstonejs/codec-openjpeg`](https://github.com/cornerstonejs/codecs). It handles 8- and 16-bit samples, one or more components, lossless and lossy codestreams, tiles stored as bare codestreams or as JP2 files, and HTJ2K. The WebAssembly (about 100 KB gzipped) is only fetched when the first JPEG 2000 tile is decoded.

Works with geotiff.js 2.x and 3.x.

## Install

```sh
npm install geotiff-jpeg2000
```

## Usage

Register the decoder with your own copy of geotiff.js, before reading any files:

```js
import { addDecoder, fromUrl } from 'geotiff';
import { registerJpeg2000 } from 'geotiff-jpeg2000';

registerJpeg2000(addDecoder);

const tiff = await fromUrl('https://example.com/morphology.ome.tif');
const image = await tiff.getImage();
const [dapi] = await image.readRasters();
```

This decodes on whatever thread geotiff.js calls the decoder from. A lossless 1024×1024 16-bit tile takes about 160 ms (a lossy one 20–70 ms), which is too long for a UI thread, so in a browser give it a pool of workers:

```js
import { addDecoder } from 'geotiff';
import { createDecoderPool, registerJpeg2000 } from 'geotiff-jpeg2000';
// Vite syntax; with webpack use new Worker(new URL(...), { type: 'module' })
import Jpeg2000Worker from 'geotiff-jpeg2000/worker?worker';
import wasmUrl from '@cornerstonejs/codec-openjpeg/decodewasm?url';

const pool = createDecoderPool({ createWorker: () => new Jpeg2000Worker(), wasmUrl });
registerJpeg2000(addDecoder, { pool, wasmUrl });
```

`wasmUrl` tells the Emscripten loader where the bundler put the `.wasm` file. Node finds it without help.

The pool also works when geotiff.js runs without its own `Pool`, for example Viv's `loadOmeTiff(url, { pool: false })`. geotiff.js 3.x calls this decoder on the main thread and leaves its own pool to the other codecs, so the setup above is all 3.x needs.

## With geotiff.js's own Pool (OpenSeadragon)

geotiff.js 2.x decodes every tile in its `Pool` workers when it is given one, and those workers don't see decoders registered on the main thread. `geotiff-jpeg2000/geotiff-worker` is a worker for that pool: geotiff's own decoders plus JPEG 2000. `geotiffWorkerFactory` passes it the options.

```js
import { Pool } from 'geotiff';
import { geotiffWorkerFactory } from 'geotiff-jpeg2000';
// Vite syntax; with webpack use new Worker(new URL(...), { type: 'module' })
import GeoTiffWorker from 'geotiff-jpeg2000/geotiff-worker?worker';
import wasmUrl from '@cornerstonejs/codec-openjpeg/decodewasm?url';

const pool = new Pool(undefined, geotiffWorkerFactory(() => new GeoTiffWorker(), { wasmUrl }));
const [band] = await image.readRasters({ pool });
```

This is how [GeoTIFFTileSource](https://github.com/pearcetm/GeoTIFFTileSource) opens JPEG 2000 slides in [OpenSeadragon](https://openseadragon.github.io). It bundles geotiff.js 2.x, so build the pool with geotiff 2.x too:

```js
import OpenSeadragon from 'openseadragon';
import { enableGeoTIFFTileSource } from 'geotiff-tilesource';

enableGeoTIFFTileSource(OpenSeadragon);
// GeoTIFFTileSource 2.3.2: replace the shared pool before opening any file.
OpenSeadragon.GeoTIFFTileSource.sharedPool.destroy();
OpenSeadragon.GeoTIFFTileSource.sharedPool = pool;
```

[pearcetm/GeoTIFFTileSource#42](https://github.com/pearcetm/GeoTIFFTileSource/pull/42) adds an option for this: `enableGeoTIFFTileSource(OpenSeadragon, { geotiffPool: pool })`.

With geotiff.js 3.x, a `Pool` only gets the tiles of decoders registered with `preferWorker`. Register on the main thread with `registerJpeg2000(addDecoder, { preferWorker: true })`, then use the same worker.

## Vite

The workers load OpenJPEG with a dynamic import, so they need ES module workers; Vite's default `iife` worker format can't split code. That entry is CommonJS, and Vite's dev server doesn't pre-bundle it when the import comes from inside `node_modules`, so in dev the tiles fail with `create is not a function`. Production builds don't need the `optimizeDeps` line.

```js
// vite.config.js
export default {
  worker: { format: 'es' },
  optimizeDeps: { include: ['@cornerstonejs/codec-openjpeg/decodewasmjs'] },
};
```

## Options

`registerJpeg2000(addDecoder, options)` takes:

- `compressions`: TIFF compression codes to register for. Default `[33005, 34712]`.
- `pool`: a pool from `createDecoderPool`. Without one, decoding happens inline.
- `preferWorker`: geotiff.js 3.x only, see above. Default `false`.
- `wasmUrl`: URL of `openjpegwasm_decode.wasm`, for bundled builds.
- `byteOrder`: `'little'` (default) or `'big'`. See below.

`geotiffWorkerFactory(createWorker, options)` takes the same options, except `pool` and `preferWorker`.

## Byte order

geotiff.js reads decoded 16-bit samples in the TIFF file's byte order, but it does not tell a decoder which order that is. A JPEG 2000 codestream has no byte order of its own, so the decoder has to be told.

`'little'` is right for little-endian files, which covers Xenium output and most files written today. For a big-endian TIFF whose codestreams hold the sample values (tifffile reads them that way), pass `byteOrder: 'big'`. tifffile itself (2024.8.30) writes big-endian JPEG 2000 TIFFs with byte-swapped samples; those read correctly with the default.

8-bit images are not affected.

## Not supported

32-bit and floating-point samples (OpenJPEG does not decode them). Aperio's YCbCr variant, compression 33003, is not supported.

Aperio 33005 was checked against OpenSlide's `CMU-1-JP2K-33005.svs`: seven tiles from tifffile and imagecodecs match to within 1, in at most 8 of 172,800 samples per tile.

## Development

```sh
npm test                           # builds, then runs the tests in Node
python scripts/make-fixtures.py    # regenerates test/fixtures (numpy, tifffile, imagecodecs)
npx vite --config demo/vite.config.js   # browser demo: OpenSeadragon viewer + decode.html
```

The fixtures are synthetic images, so the repository contains no third-party image data.

## License

MIT. OpenJPEG is BSD-2-Clause; `@cornerstonejs/codec-openjpeg` is MIT.
