import { platform } from '@/app/services';
import { CancellationTokenSource } from '@/core/async';
import { LspService } from '@/features/lsp/service';
import { useLanguageServerStatus } from '@/features/lsp/stores/statusStore';
import { useWorkspace } from '@/state/workspace.store';
import { SourceResolver, listSourceFiles, type Resolved, type SourceTarget } from './sourceMap';

/** The IDE-wired SourceResolver (one per open folder; reset when the folder changes). */
let current: { root: string; resolver: SourceResolver } | null = null;
const MAX_READ = 1_000_000;

function make(root: string): SourceResolver {
  const fs = (): ReturnType<typeof platform>['fs'] => platform().fs;
  return new SourceResolver({
    listFiles: () => listSourceFiles(root, (p) => fs().readDir(p)),
    exists: async (p) => (await fs().stat(p)) !== null,
    readText: async (p) => {
      const st = await fs().stat(p);
      if (!st || st.size > MAX_READ) return null;
      return new TextDecoder('utf-8').decode(await fs().readBytes(p));
    },
    workspaceSymbols: async (q) => {
      if (useLanguageServerStatus.getState().state !== 'ready') return [];
      const cts = new CancellationTokenSource();
      const t = setTimeout(() => cts.cancel(), 3000);
      try { return (await LspService.workspaceSymbols(q, cts.token)).filter((s) => !!s.path).map((s) => ({ path: s.path as string, line: s.nameLine, name: s.name, container: s.containerName })); } finally { clearTimeout(t); }
    },
  });
}

export function sourceResolver(): SourceResolver {
  const root = useWorkspace.getState().root ?? '';
  if (!current || current.root !== root) current = { root, resolver: make(root) };
  return current.resolver;
}

export const resolveSource = (t: SourceTarget): Promise<Resolved | null> => sourceResolver().resolve(t);
export const resetSourceResolver = (): void => { current?.resolver.clear(); current = null; };
