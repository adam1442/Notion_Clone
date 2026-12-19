import { dirname } from '@/platform/path';
import { projectService } from '@/features/project/projectService';
import { extName } from '@/features/xaml/project/core/dataContext';
import { envFor } from '@/features/xaml/project/providers/envRegistry';
import { completionContributors, type CompletionContributor } from '@/features/xaml/service/contributors';
import type { CompletionEntry } from '@/features/xaml/service/types';
import { resxVersion } from './customEditor';
import { designerClassName, propertyNames } from './designer';
import { parseResx } from './resxDoc';
import { listGroups, readBytesText } from './resxGroup';

interface KeyInfo { prop: string; value: string }
interface Cached { version: number; classes: Map<string, KeyInfo[]>; loading: boolean }

const cache = new Map<string, Cached>();

/** Reads the neutral .resx files of a project (keys + values) into a bounded cache; refreshed when the grid wrote something. */
export async function warmResxKeys(projectDir: string): Promise<void> {
  const cur = cache.get(projectDir);
  if (cur?.loading || (cur && cur.version === resxVersion.value)) return;
  const entry: Cached = cur ?? { version: -1, classes: new Map(), loading: true };
  entry.loading = true;
  cache.set(projectDir, entry);
  try {
    const classes = new Map<string, KeyInfo[]>();
    for (const g of (await listGroups(projectDir, new AbortController().signal)).slice(0, 200)) {
      const d = parseResx(await readBytesText(g.neutral).catch(() => ''));
      const cls = designerClassName(g.name);
      const strs = d.entries.filter((e) => e.isString);
      const names = propertyNames(strs.map((e) => e.name), cls);
      classes.set(cls, strs.slice(0, 5000).map((e) => ({ prop: names.get(e.name) ?? e.name, value: e.value })));
    }
    entry.classes = classes;
    entry.version = resxVersion.value;
  } finally {
    entry.loading = false;
  }
}

/** `{x:Static res:Strings.|}` → resource property names of the Designer class, read straight from the .resx (works before the Designer exists). */
const contributor: CompletionContributor = {
  id: 'resx.staticMembers',
  match: ({ ctx }) => ctx.kind === 'markup' && extName(ctx.mctx.ext) === 'Static',
  provide(input): CompletionEntry[] {
    const ctx = input.ctx;
    if (ctx.kind !== 'markup') return [];
    const env = envFor(input.doc, input.catalog);
    const m = /^(?:[\w.-]+:)?([\p{L}_][\p{L}\p{Nd}_]*)\.([^.]*)$/u.exec(ctx.mctx.prefix);
    if (!env || !m) return [];
    const project = projectService.getProjectForFile(env.path);
    if (!project) return [];
    const dir = dirname(project.path);
    const c = cache.get(dir);
    if (!c || c.version !== resxVersion.value) void warmResxKeys(dir);
    const keys = c?.classes.get(m[1]);
    if (!keys) return [];
    const dot = ctx.mctx.prefix.lastIndexOf('.');
    const range = { start: ctx.mctx.replace.start + dot + 1, end: ctx.mctx.replace.end };
    return keys.map((k) => ({ label: k.prop, kind: 'property', insertText: k.prop, detail: k.value.length > 60 ? `${k.value.slice(0, 60)}…` : k.value, documentation: k.value, sortText: `0${k.prop}`, range }));
  },
};

let installed: { dispose(): void } | null = null;
export function installResxCompletion(): void {
  installed ??= completionContributors.register(contributor);
}
