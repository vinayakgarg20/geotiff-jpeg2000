/// <reference lib="webworker" />
import { createCodec, type Codec } from './codec.js';
import type { WorkerReply, WorkerRequest } from './protocol.js';

// Worker entry for createDecoderPool. The pool sends `init` first, so the codec is created
// with the page's wasmUrl before any decode arrives.
const scope = self as unknown as DedicatedWorkerGlobalScope;
let codec: Codec = createCodec();

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.type === 'init') {
    codec = createCodec({ wasmUrl: request.wasmUrl });
    return;
  }
  let reply: WorkerReply;
  try {
    const image = await codec.decode(new Uint8Array(request.bytes));
    reply = { id: request.id, image };
    scope.postMessage(reply, [image.data.buffer]);
  } catch (error) {
    reply = { id: request.id, error: error instanceof Error ? error.message : String(error) };
    scope.postMessage(reply);
  }
};
