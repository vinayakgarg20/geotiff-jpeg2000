import OpenSeadragon from 'openseadragon';
import { Pool } from 'geotiff';
import { enableGeoTIFFTileSource } from 'geotiff-tilesource';
import { geotiffWorkerFactory } from 'geotiff-jpeg2000';
import GeoTiffWorker from 'geotiff-jpeg2000/geotiff-worker?worker';
import wasmUrl from '@cornerstonejs/codec-openjpeg/decodewasm?url';

const log = (line) => {
  document.getElementById('log').textContent += `${line}\n`;
};

const pool = new Pool(undefined, geotiffWorkerFactory(() => new GeoTiffWorker(), { wasmUrl }));
enableGeoTIFFTileSource(OpenSeadragon, { geotiffPool: pool });
// Releases without the geotiffPool option (2.3.2 and earlier) keep their own pool.
if (OpenSeadragon.GeoTIFFTileSource.sharedPool !== pool) {
  OpenSeadragon.GeoTIFFTileSource.sharedPool.destroy();
  OpenSeadragon.GeoTIFFTileSource.sharedPool = pool;
}

const viewer = OpenSeadragon({
  element: document.getElementById('viewer'),
  prefixUrl: 'https://openseadragon.github.io/openseadragon/images/',
  crossOriginPolicy: 'Anonymous',
});

async function open(input, name) {
  viewer.close();
  try {
    const sources = await OpenSeadragon.GeoTIFFTileSource.getAllTileSources(input, {});
    // Slides often carry a label and a macro image as extra sources; show the largest.
    const largest = sources.reduce((a, b) => (b.width * b.height > a.width * a.height ? b : a));
    const compression = largest.GeoTIFFImages[0].fileDirectory.Compression;
    viewer.open(largest);
    log(`${name}: ${largest.width}x${largest.height}, compression ${compression}`);
  } catch (error) {
    log(`${name}: ${error.message}`);
  }
}

document.getElementById('file').addEventListener('change', (event) => {
  const [file] = event.target.files;
  if (file) {
    open(file, file.name);
  }
});
document.getElementById('open-url').addEventListener('submit', (event) => {
  event.preventDefault();
  const url = document.getElementById('url').value;
  open(url, url);
});

const sample = document.getElementById('sample');
const openSample = () => open(new URL(sample.value, location.href).href, sample.value);
sample.addEventListener('change', openSample);
openSample();
