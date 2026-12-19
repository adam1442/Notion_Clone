import type { ExpNode } from '@/features/explorer/nodes';
import { dirname } from '@/platform/path';
import { GENERATED_GROUPS } from './patterns';
import { scanGenerated, type GeneratedFile } from './scan';

const GROUP_CAP = 400;

/** Explorer children of a project's “Generated” node: one folder-like node per group, read-only file nodes inside. */
export async function generatedChildren(projectPath: string): Promise<ExpNode[]> {
  const scan = await scanGenerated(projectPath);
  if (scan.files.length === 0) {
    return [{ id: `genmsg:${projectPath}`, kind: 'message', name: 'No generated files yet — build the project (or enable “Emit generated files”).', projectPath }];
  }
  const out: ExpNode[] = [];
  for (const g of GENERATED_GROUPS) {
    const list = scan.files.filter((f) => f.group === g);
    if (!list.length) continue;
    const kids: ExpNode[] = list.slice(0, GROUP_CAP).map((f) => fileNode(f, projectPath));
    if (list.length > GROUP_CAP) kids.push({ id: `genmore:${projectPath}:${g}`, kind: 'message', name: `… ${list.length - GROUP_CAP} more not shown`, projectPath });
    out.push({ id: `genG:${projectPath}:${g}`, kind: 'generated', name: g, projectPath, children: kids, loaded: true, secondary: String(list.length), data: { group: g } });
  }
  if (scan.truncated) out.push({ id: `gentrunc:${projectPath}`, kind: 'message', name: 'Scan limit reached (Settings ▸ Tools ▸ Generated Sources).', projectPath });
  return out;
}

function fileNode(f: GeneratedFile, projectPath: string): ExpNode {
  const dir = dirname(f.rel);
  return { id: `genF:${f.path}`, kind: 'file', name: f.name, path: f.path, projectPath, secondary: dir && dir !== '.' ? dir : undefined, data: { generated: true } };
}
