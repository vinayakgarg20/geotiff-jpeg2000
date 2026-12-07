import type { CodecOptions, DecodedImage, DecoderPool } from './types.js';
import type { WorkerReply, WorkerRequest } from './protocol.js';

export interface PoolOptions extends CodecOptions {
  /**
   * Creates one decoder worker running `geotiff-jpeg2000/worker`. With Vite:
   * `import Jpeg2000Worker from 'geotiff-jpeg2000/worker?worker'; () => new Jpeg2000Worker()`.
   */
  createWorker: () => Worker;
  /** Number of workers. Defaults to half the logical cores, between 1 and 4. */
  size?: number;
}

interface Pending {
  resolve: (image: DecodedImage) => void;
  reject: (error: Error) => void;
}

interface Slot {
  worker: Worker;
  pending: Map<number, Pending>;
}

function defaultSize(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.min(4, Math.max(1, Math.floor(cores / 2)));
}

/**
 * A small pool of decoder workers. Workers start on the first decode and each job goes to the
 * worker with the fewest jobs in flight. A worker that crashes fails its own jobs and is
 * replaced on the next decode.
 */
export function createDecoderPool(options: PoolOptions): DecoderPool {
  const { createWorker, wasmUrl } = options;
  const size = options.size ?? defaultSize();
  const slots: (Slot | undefined)[] = new Array(size).fill(undefined);
  let nextId = 0;
  let destroyed = false;

  const failAll = (slot: Slot, error: Error) => {
    for (const { reject } of slot.pending.values()) {
      reject(error);
    }
    slot.pending.clear();
  };

  const start = (index: number): Slot => {
    const worker = createWorker();
    const slot: Slot = { worker, pending: new Map() };
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      const reply = event.data;
      const job = slot.pending.get(reply.id);
      if (!job) {
        return;
      }
      slot.pending.delete(reply.id);
      if ('error' in reply) {
        job.reject(new Error(reply.error));
      } else {
        job.resolve(reply.image);
      }
    };
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault?.();
      failAll(slot, new Error(`JPEG 2000 worker failed: ${event.message || 'unknown error'}`));
      worker.terminate();
      slots[index] = undefined;
    };
    const init: WorkerRequest = { type: 'init', wasmUrl: wasmUrl ? String(wasmUrl) : undefined };
    worker.postMessage(init);
    slots[index] = slot;
    return slot;
  };

  const pick = (): Slot => {
    let best = -1;
    let bestLoad = Infinity;
    for (let i = 0; i < size; i++) {
      const load = slots[i]?.pending.size ?? 0;
      if (load < bestLoad) {
        best = i;
        bestLoad = load;
      }
    }
    return slots[best] ?? start(best);
  };

  return {
    decode(bytes) {
      if (destroyed) {
        return Promise.reject(new Error('JPEG 2000 decoder pool was destroyed'));
      }
      const slot = pick();
      const id = nextId++;
      return new Promise<DecodedImage>((resolve, reject) => {
        slot.pending.set(id, { resolve, reject });
        const request: WorkerRequest = { type: 'decode', id, bytes };
        slot.worker.postMessage(request, [bytes]);
      });
    },
    destroy() {
      destroyed = true;
      slots.forEach((slot, index) => {
        if (slot) {
          failAll(slot, new Error('JPEG 2000 decoder pool was destroyed'));
          slot.worker.terminate();
          slots[index] = undefined;
        }
      });
    },
  };
}
