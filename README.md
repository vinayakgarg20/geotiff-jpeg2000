# geotiff-jpeg2000

JPEG 2000 decoding for [geotiff.js](https://github.com/geotiffjs/geotiff.js), so TIFFs with compression 34712 can be read in the browser without converting them first. 10x Genomics Xenium morphology images are one common example; Bio-Formats can also write JPEG 2000 OME-TIFFs.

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

The pool also works when geotiff.js runs without its own `Pool`, for example Viv's `loadOmeTiff(url, { pool: false })`. geotiff.js 2.x workers do not see decoders registered on the main thread, so with geotiff 2.x and a geotiff `Pool`, read JPEG 2000 files without the geotiff pool and let this package's pool do the work. geotiff.js 3.x calls this decoder on the main thread and leaves its pool to the other codecs.

## Options

`registerJpeg2000(addDecoder, options)` takes:

- `compressions`: TIFF compression codes to register for. Default `[34712]`.
- `pool`: a pool from `createDecoderPool`. Without one, decoding happens inline.
- `wasmUrl`: URL of `openjpegwasm_decode.wasm`, for bundled builds.
- `byteOrder`: `'little'` (default) or `'big'`. See below.

## Byte order

geotiff.js reads decoded 16-bit samples in the TIFF file's byte order, but it does not tell a decoder which order that is. A JPEG 2000 codestream has no byte order of its own, so the decoder has to be told.

`'little'` is right for little-endian files, which covers Xenium output and most files written today. For a big-endian TIFF whose codestreams hold the sample values (tifffile reads them that way), pass `byteOrder: 'big'`. tifffile itself (2024.8.30) writes big-endian JPEG 2000 TIFFs with byte-swapped samples; those read correctly with the default.

8-bit images are not affected.

## Not supported

32-bit and floating-point samples (OpenJPEG does not decode them). Aperio SVS compressions 33003 and 33005 are not registered by default and have not been tested yet.

## Development

```sh
npm test                           # builds, then runs the tests in Node
python scripts/make-fixtures.py    # regenerates test/fixtures (numpy, tifffile, imagecodecs)
npx vite --config demo/vite.config.js   # browser demo
```

The fixtures are synthetic images, so the repository contains no third-party image data.

## License

MIT. OpenJPEG is BSD-2-Clause; `@cornerstonejs/codec-openjpeg` is MIT.
