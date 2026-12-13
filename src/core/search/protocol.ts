import { SearchEngine, type IndexSnapshot, type SearchHit, type SearchInput } from './engine';

/**
 * Message protocol between the UI thread and the search worker. The handler is a plain function over
 * a `post` callback, so the very same code runs inside a Web Worker (production) and in-thread
 * (tests, and browsers without workers) without any behavioural difference.
 */
export type SearchRequest =
  | { type: 'load'; snapshot: IndexSnapshot | null }
  | { type: 'sync'; upserts: SearchInput[]; removes: string[] }
  | { type: 'search'; rid: number; query: string; limit: number };

export type SearchResponse =
  | { type: 'ready'; stamps: Record<string, string> }
  | { type: 'synced'; size: number }
  | { type: 'results'; rid: number; hits: SearchHit[] }
  | { type: 'snapshot'; snapshot: IndexSnapshot };

/** Wait this long after the last change before serialising the index for persistence. */
export const SNAPSHOT_DEBOUNCE_MS = 1500;

export interface Scheduler {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

const defaultScheduler: Scheduler = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createSearchHandler(
  post: (message: SearchResponse) => void,
  scheduler: Scheduler = defaultScheduler,
): (message: SearchRequest) => void {
  const engine = new SearchEngine();
  let timer: unknown = null;

  const scheduleSnapshot = (): void => {
    if (timer !== null) scheduler.clear(timer);
    timer = scheduler.set(() => {
      timer = null;
      post({ type: 'snapshot', snapshot: engine.snapshot() });
    }, SNAPSHOT_DEBOUNCE_MS);
  };

  return (message) => {
    switch (message.type) {
      case 'load':
        if (message.snapshot) engine.restore(message.snapshot);
        post({ type: 'ready', stamps: engine.stampsObject() });
        break;
      case 'sync':
        for (const id of message.removes) engine.remove(id);
        for (const input of message.upserts) engine.upsert(input);
        if (message.removes.length > 50) engine.vacuum();
        post({ type: 'synced', size: engine.size });
        scheduleSnapshot();
        break;
      case 'search':
        post({
          type: 'results',
          rid: message.rid,
          hits: engine.search(message.query, message.limit),
        });
        break;
    }
  };
}
