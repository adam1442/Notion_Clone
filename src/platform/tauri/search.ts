import type { SearchMatch, SearchQuery, SearchService } from '../types';
import { EventRouter, invoke, newId } from './core';

interface BatchPayload { id: string; matches: SearchMatch[] }
interface FilesPayload { id: string; files: string[] }
interface DonePayload { id: string; status: 'done' | 'capped' | 'cancelled' | 'error'; filesScanned: number; matches: number; errors: number; elapsedMs: number; error?: string }

const batchRouter = new EventRouter<BatchPayload>('search://batch');
const filesRouter = new EventRouter<FilesPayload>('search://files');
const doneRouter = new EventRouter<DonePayload>('search://done');

interface Request {
  mode: 'text' | 'files';
  root: string;
  pattern?: string;
  isRegex?: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  include?: string[];
  exclude?: string[];
  respectGitignore: boolean;
  maxResults?: number;
  maxFileSize?: number;
}

/**
 * Streams the batches of one native search as an async iterable.
 * Cancellation: aborting the signal sends `search_cancel` (the walker stops within one entry / 256 lines);
 * leaving the loop early (`break`) disposes the native search. Routes are removed in every case.
 */
async function* stream<T>(request: Request, signal: AbortSignal, kind: 'batch' | 'files'): AsyncGenerator<T[]> {
  if (signal.aborted) return;
  const id = newId('s');
  const queue: T[][] = [];
  let done: DonePayload | undefined;
  let wake: (() => void) | undefined;
  const notify = (): void => {
    wake?.();
    wake = undefined;
  };
  const offs = await Promise.all([
    kind === 'batch'
      ? batchRouter.add(id, (p) => {
          queue.push(p.matches as unknown as T[]);
          notify();
        })
      : filesRouter.add(id, (p) => {
          queue.push(p.files as unknown as T[]);
          notify();
        }),
    doneRouter.add(id, (p) => {
      done = p;
      notify();
    }),
  ]);
  const onAbort = (): void => {
    void invoke<void>('search_cancel', { id }).catch(() => undefined);
    notify();
  };
  signal.addEventListener('abort', onAbort);
  try {
    await invoke<void>('search_start', { id, request });
    while (true) {
      const next = queue.shift();
      if (next) {
        yield next;
        continue;
      }
      if (done || signal.aborted) break;
      await new Promise<void>((resolve) => {
        wake = resolve;
        if (queue.length > 0 || done || signal.aborted) notify();
      });
    }
    if (done?.status === 'error') throw new Error(done.error ?? 'search failed');
  } finally {
    signal.removeEventListener('abort', onAbort);
    offs.forEach((off) => off());
    if (!done) void invoke<void>('search_dispose', { id }).catch(() => undefined); // aborted or consumer left early
  }
}

export class TauriSearch implements SearchService {
  findInFiles(q: SearchQuery, signal: AbortSignal): AsyncIterable<SearchMatch[]> {
    return stream<SearchMatch>(
      {
        mode: 'text',
        root: q.root,
        pattern: q.pattern,
        isRegex: q.isRegex,
        caseSensitive: q.caseSensitive,
        wholeWord: q.wholeWord,
        include: q.include,
        exclude: q.exclude,
        respectGitignore: q.respectGitignore,
        maxResults: q.maxResults,
        maxFileSize: q.maxFileSize,
      },
      signal,
      'batch',
    );
  }

  listFiles(root: string, opts: { exclude?: string[]; respectGitignore: boolean }, signal: AbortSignal): AsyncIterable<string[]> {
    return stream<string>({ mode: 'files', root, exclude: opts.exclude, respectGitignore: opts.respectGitignore }, signal, 'files');
  }

  async disposeAll(): Promise<void> {
    await invoke<void>('search_dispose_all').catch(() => undefined);
  }
}
