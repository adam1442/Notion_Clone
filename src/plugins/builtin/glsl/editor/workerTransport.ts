// The real worker. Kept apart from client.ts so that tests never import `?worker&inline`.
import GlslWorker from './glsl.worker.ts?worker&inline';
import type { Transport } from './client';
import type { FromServer } from './protocol';

export function createWorkerTransport(): Transport {
  const worker = new GlslWorker();
  return {
    post: (message) => worker.postMessage(message),
    onMessage: (listener) => {
      worker.onmessage = (event: MessageEvent<FromServer>) => listener(event.data);
    },
    onCrash: (listener) => {
      worker.onerror = (event) => listener(event.message || 'worker error');
    },
    terminate: () => worker.terminate(),
  };
}
