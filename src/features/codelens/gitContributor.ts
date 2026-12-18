import { relTime, shortHash } from '@/features/git/utils';
import { symbolsOf } from './classify';
import type { CodeLensContributor, Lens } from './registry';

/** Git authorship lens: “Author, 3 days ago” per type and method (declaration line; types: newest line of the body). Off by default. */
export const gitContributor: CodeLensContributor = {
  id: 'git',
  title: 'Git authorship',
  settingKey: 'git',
  languages: ['csharp'],
  async provide(model) {
    const [{ repoFile }, { getBlame }, { showCommitInLog }] = await Promise.all([
      import('@/features/git/editor/editorUtil'),
      import('@/features/git/editor/blame'),
      import('@/features/git/log/logStore'),
    ]);
    const rf = repoFile(model);
    if (!rf) return [];
    const blame = await getBlame(rf.root, rf.rel);
    if (blame.length === 0) return [];
    const byLine = new Map(blame.map((b) => [b.line, b]));
    const out: Lens[] = [];
    for (const sym of symbolsOf(model).values()) {
      if (sym.cat === 'field' || sym.cat === 'property' || sym.cat === 'event' || sym.cat === 'enum') continue;
      let best = byLine.get(sym.line);
      if (sym.endLine > sym.line) for (let l = sym.line; l <= sym.endLine; l++) { const b = byLine.get(l); if (b && (!best || b.time > best.time)) best = b; }
      if (!best) continue;
      const uncommitted = /^0+$/.test(best.hash);
      out.push({
        range: { startLineNumber: sym.line, startColumn: sym.column, endLineNumber: sym.line, endColumn: sym.column + sym.name.length },
        command: uncommitted
          ? { id: 'kk.codelens.noop', title: 'Not committed yet' }
          : { id: 'kk.codelens.showCommit', title: `${best.author}, ${relTime(best.time)}`, tooltip: `${shortHash(best.hash)} ${best.summary}`, args: [best.hash] },
      });
    }
    void showCommitInLog;
    return out;
  },
};
