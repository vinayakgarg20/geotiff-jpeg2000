import { addDecoder, fromUrl } from 'geotiff';
import { createCodec, createDecoderPool, registerJpeg2000 } from 'geotiff-jpeg2000';
import Jpeg2000Worker from 'geotiff-jpeg2000/worker?worker';
import wasmUrl from '@cornerstonejs/codec-openjpeg/decodewasm?url';

const log = (line) => {
  document.getElementById('log').textContent += `${line}\n`;
};

async function main() {
  const pool = createDecoderPool({ createWorker: () => new Jpeg2000Worker(), wasmUrl, size: 4 });
  registerJpeg2000(addDecoder, { pool });

  const tiff = await fromUrl(new URL('u16-le.tif', location.href).href);
  const image = await tiff.getImage();
  let start = performance.now();
  const [band] = await image.readRasters();
  log(`read ${image.getWidth()}x${image.getHeight()} in ${(performance.now() - start).toFixed(0)} ms`);

  let min = Infinity;
  let max = -Infinity;
  for (const v of band) {
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  const canvas = document.getElementById('view');
  canvas.width = image.getWidth();
  canvas.height = image.getHeight();
  const ctx = canvas.getContext('2d');
  const rgba = ctx.createImageData(canvas.width, canvas.height);
  for (let i = 0; i < band.length; i++) {
    const g = Math.round(((band[i] - min) / (max - min)) * 255);
    rgba.data.set([g, g, g, 255], i * 4);
  }
  ctx.putImageData(rgba, 0, 0);
  log(`values ${min}..${max}`);

  // Throughput: the same 300x200 lossless codestream decoded 16 times.
  const bytes = await (await fetch('u16-lossless.j2k')).arrayBuffer();
  const codec = createCodec({ wasmUrl });
  await codec.decode(new Uint8Array(bytes));
  start = performance.now();
  for (let i = 0; i < 16; i++) {
    await codec.decode(new Uint8Array(bytes));
  }
  log(`main thread: 16 decodes in ${(performance.now() - start).toFixed(0)} ms`);
  await Promise.all(Array.from({ length: 4 }, () => pool.decode(bytes.slice(0))));
  start = performance.now();
  await Promise.all(Array.from({ length: 16 }, () => pool.decode(bytes.slice(0))));
  log(`pool of 4: 16 decodes in ${(performance.now() - start).toFixed(0)} ms`);
  log('done');
}

main().catch((error) => log(`error: ${error.message}`));
