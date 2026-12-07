import { readFileSync } from 'node:fs';

export const W = 300;
export const H = 200;

export function fixture(name: string): ArrayBuffer {
  const buf = readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

export const truthU16 = () => new Uint16Array(fixture('truth-u16.raw'));
export const truthRgb8 = () => new Uint8Array(fixture('truth-rgb8.raw'));

/** Largest absolute difference, or -1 when the lengths differ. */
export function maxDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length) {
    return -1;
  }
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    max = Math.max(max, Math.abs(a[i] - b[i]));
  }
  return max;
}
