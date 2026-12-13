/// <reference lib="webworker" />
import { createSearchHandler, type SearchRequest } from '@/core/search/protocol';

/**
 * Entry of the search Web Worker: all indexing and querying happens here so typing in the palette and
 * saving pages never block the UI thread. It is only a transport shell around the pure handler.
 */
const handler = createSearchHandler((message) => self.postMessage(message));
self.onmessage = (event: MessageEvent<SearchRequest>) => handler(event.data);
