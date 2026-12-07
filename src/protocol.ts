import type { DecodedImage } from './types.js';

export type WorkerRequest =
  | { type: 'init'; wasmUrl?: string }
  | { type: 'decode'; id: number; bytes: ArrayBuffer };

export type WorkerReply = { id: number; image: DecodedImage } | { id: number; error: string };
