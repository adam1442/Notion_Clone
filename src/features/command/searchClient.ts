import type { ID, Page } from '@/core/model/types';
import type { DatabaseMeta } from '@/core/model/database';
import { searchIndexRepo } from '@/core/repo/backupRepo';
import type { SearchHit, SearchInput } from '@/core/search/engine';
import { rowPropsText } from '@/core/search/extract';
import {
  createSearchHandler,
  type SearchRequest,
  type SearchResponse,
} from '@/core/search/protocol';
// `?worker&inline` embeds the worker in the bundle, so it also works from the single-file build
// (ADR-0002) and offline from the service worker cache; CSP needs `worker-src blob:` (docs/SECURITY.md).
import SearchWorker from './search.worker?worker&inline';

const stampOf = (page: Page): string => `${page.updatedAt}|${page.archivedAt ?? 0}|${page.title.length}`;

function toInput(page: Page, metas: Readonly<Record<ID, DatabaseMeta>>): SearchInput {
  return {
    id: page.id,
    title: page.title,
    kind: page.kind,
    parentId: page.parentId,
    icon: page.icon,
    archived: page.archivedAt !== null,
    content: page.content,
    propsText: page.parentId ? rowPropsText(page, metas[page.parentId]) : '',
    stamp: stampOf(page),
  };
}

/**
 * UI-thread side of the index. It owns what the worker has been told (`known`: id -> stamp) so that a sync
 * only transfers pages that changed since, and persists the snapshots the worker emits. If Workers are not
 * available the very same handler runs in-thread (tests, locked-down browsers).
 */
export class SearchClient {
  private post: (message: SearchRequest) => void;
  private readonly pending = new Map<number, (hits: SearchHit[]) => void>();
  private known = new Map<ID, string>();
  private rid = 0;
  private readyFlag = false;
  private resolveReady: () => void = () => undefined;
  readonly ready: Promise<void> = new Promise((resolve) => {
    this.resolveReady = resolve;
  });

  constructor() {
    if (typeof Worker !== 'undefined') {
      const worker = new SearchWorker();
      worker.onmessage = (event: MessageEvent<SearchResponse>) => this.onMessage(event.data);
      this.post = (message) => worker.postMessage(message);
    } else {
      const handler = createSearchHandler((message) => queueMicrotask(() => this.onMessage(message)));
      this.post = (message) => queueMicrotask(() => handler(message));
    }
    void searchIndexRepo
      .load()
      .catch(() => undefined)
      .then((record) => {
        this.post({
          type: 'load',
          snapshot: record
            ? { version: record.version, stamps: record.stamps, index: record.index }
            : null,
        });
      });
  }

  get isReady(): boolean {
    return this.readyFlag;
  }

  private onMessage(message: SearchResponse): void {
    switch (message.type) {
      case 'ready':
        this.known = new Map(Object.entries(message.stamps));
        this.readyFlag = true;
        this.resolveReady();
        break;
      case 'results':
        this.pending.get(message.rid)?.(message.hits);
        this.pending.delete(message.rid);
        break;
      case 'snapshot':
        void searchIndexRepo
          .save({ ...message.snapshot, savedAt: Date.now() })
          .catch(() => undefined);
        break;
      case 'synced':
        break;
    }
  }

  /** Sends only what differs from what the worker already holds. Returns the number of pages sent. */
  sync(pages: Readonly<Record<ID, Page>>, metas: Readonly<Record<ID, DatabaseMeta>>): number {
    if (!this.readyFlag) return 0;
    const upserts: SearchInput[] = [];
    for (const page of Object.values(pages)) {
      if (this.known.get(page.id) === stampOf(page)) continue;
      upserts.push(toInput(page, metas));
      this.known.set(page.id, stampOf(page));
    }
    const removes = [...this.known.keys()].filter((id) => !(id in pages));
    for (const id of removes) this.known.delete(id);
    if (upserts.length === 0 && removes.length === 0) return 0;
    // Large first builds are chunked so a single message never blocks the worker for long.
    for (let i = 0; i < Math.max(1, upserts.length); i += 250) {
      this.post({ type: 'sync', upserts: upserts.slice(i, i + 250), removes: i === 0 ? removes : [] });
    }
    return upserts.length + removes.length;
  }

  search(query: string, limit = 30): Promise<SearchHit[]> {
    this.rid += 1;
    const rid = this.rid;
    return new Promise((resolve) => {
      this.pending.set(rid, resolve);
      this.post({ type: 'search', rid, query, limit });
    });
  }
}

let client: SearchClient | null = null;

export function getSearchClient(): SearchClient {
  client ??= new SearchClient();
  return client;
}
