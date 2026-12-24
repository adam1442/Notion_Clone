// Worker entry: forwards messages to the server. Everything testable lives in server.ts.
import { GlslServer } from './server';
import type { FromServer, ToServer } from './protocol';

const scope = self as unknown as {
  onmessage: ((event: { data: ToServer }) => void) | null;
  postMessage(message: FromServer, transfer?: ArrayBufferLike[]): void;
};

const server = new GlslServer({ post: (message, transfer) => scope.postMessage(message, transfer) });
scope.onmessage = (event) => server.handle(event.data);
