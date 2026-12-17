import { CancellationTokenSource } from '@/core/async';
import { EditorService } from '@/features/editor/service/EditorService';
import { LspService, type LspSymbol } from '@/features/lsp/service';
import { useLanguageServerStatus } from '@/features/lsp/stores/statusStore';
import { useWorkspace } from '@/state/workspace.store';
import { isUnder } from '@/platform/path';
import { MISS, TopK, extractPositions, prepareQuery, scoreText, toRanges } from '../fuzzy';
import { tick, type SearchProvider, type SearchResult } from '../types';
import { openPath } from './filesProvider';
import { typeIndex, type LocalSymbol } from './typeIndex';

const TYPE_KINDS = new Set([5, 10, 11, 23]); // class, enum, interface, struct
const MEMBER_KINDS = new Set([6, 7, 8, 9, 12, 13, 14, 22, 24]);
const LOCAL_TYPE = new Set(['class', 'interface', 'struct', 'enum', 'record']);

function symResult(kind: 'class' | 'symbol', name: string, sprite: string, container: string | undefined, path: string | undefined, line: number, col: number, q: ReturnType<typeof prepareQuery>, score: number): SearchResult {
  const rel = path ? EditorService.relativePath(path) : '';
  return {
    id: `${kind}:${name}:${path}:${line}`, kind, title: name, titleRanges: toRanges(extractPositions(q, name)), detail: [container, rel].filter(Boolean).join('  ·  '),
    symbol: sprite, score, group: kind === 'class' ? 'Classes' : 'Symbols', path, line, column: col, run: () => path && openPath(path, line, col),
  };
}

function make(id: 'classes' | 'symbols'): SearchProvider {
  const wantType = id === 'classes';
  return {
    id,
    tab: id,
    label: wantType ? 'Classes' : 'Symbols',
    async search(query, signal, onBatch, opts) {
      const q = prepareQuery(query);
      if (q.length === 0) return onBatch([]);
      const root = useWorkspace.getState().root;
      const top = new TopK(60);
      const results: SearchResult[] = [];
      const seen = new Set<string>();
      const add = (name: string, sprite: string, container: string | undefined, path: string | undefined, line: number, col: number): void => {
        const s = scoreText(q, name);
        if (s === MISS) return;
        const key = `${name}|${path}|${line}`;
        if (seen.has(key)) return;
        seen.add(key);
        results.push(symResult(wantType ? 'class' : 'symbol', name, sprite, container, path, line, col, q, s));
        top.push(results.length - 1, s, name.length);
      };
      const flush = (): void => onBatch(top.idx.map((i) => results[i]));

      // 1) language server (workspace/symbol), when ready
      if (useLanguageServerStatus.getState().state === 'ready') {
        const cts = new CancellationTokenSource();
        signal.addEventListener('abort', () => cts.cancel(), { once: true });
        const syms: LspSymbol[] = await LspService.workspaceSymbols(query.replace(/:\d+.*$/, '').trim(), cts.token).catch(() => []);
        if (signal.aborted) return;
        for (const s of syms) {
          if (!(wantType ? TYPE_KINDS.has(s.kind) : MEMBER_KINDS.has(s.kind))) continue;
          if (!opts.includeNonProject && s.path && root && !isUnder(root, s.path)) continue;
          add(s.name, s.spriteKind, s.containerName, s.path, s.nameLine, s.nameColumn);
        }
        flush();
      }
      // 2) local declaration index (fallback / supplement), scanned lazily while the popup is open
      const scanDone = typeIndex.ensure(opts.session);
      let lastVersion = -1;
      for (let round = 0; round < 2000; round++) {
        if (signal.aborted) return;
        if (typeIndex.version !== lastVersion) {
          lastVersion = typeIndex.version;
          const all = typeIndex.all();
          for (let i = 0; i < all.length; i++) {
            const l: LocalSymbol = all[i];
            if (LOCAL_TYPE.has(l.kind) !== wantType) continue;
            add(l.name, l.kind, l.container, l.path, l.line, 1);
          }
          flush();
        }
        const finished = await Promise.race([scanDone.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 150))]);
        if (finished) {
          lastVersion = -1;
          if (typeIndex.version !== lastVersion) {
            const all = typeIndex.all();
            for (const l of all) if (LOCAL_TYPE.has(l.kind) === wantType) add(l.name, l.kind, l.container, l.path, l.line, 1);
            flush();
          }
          return;
        }
        await tick();
      }
    },
  };
}

export const classesProvider = make('classes');
export const symbolsProvider = make('symbols');
