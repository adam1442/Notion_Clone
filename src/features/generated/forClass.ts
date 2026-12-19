import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { chooseDialog } from '@/features/project/dialogs';
import { activeFilePath, listProjectModels, projectForFile } from '@/features/project/pickProject';
import { getRuntime } from '@/features/xaml/project/runtime/service';
import { readText } from '@/platform/fsUtils';
import { basename } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { nameMatchesClass } from './patterns';
import { scanGenerated, type GeneratedFile } from './scan';

const CONTENT_SCAN_LIMIT = 300;
const CONTENT_SCAN_MAX_BYTES = 300 * 1024;

/** Name of the C# type around the caret (CsIndex), else the word at the caret, else the file name (`MainWindow.xaml.cs` → `MainWindow`). */
export function classAtCursor(): { name: string; file: string } | null {
  const ed = EditorService.activeEditor;
  const model = ed?.getModel();
  const pos = ed?.getPosition();
  const file = EditorService.activePath ?? activeFilePath();
  if (!file) return null;
  if (ed && model && pos) {
    const offset = model.getOffsetAt(pos);
    let best: { name: string; span: number } | null = null;
    for (const p of getRuntime()?.allProjects() ?? []) {
      for (const t of p.cs.fileInfo(file)?.types ?? []) {
        if (t.bodyStart < 0 || offset < t.nameStart || offset > t.bodyEnd) continue;
        const span = t.bodyEnd - t.nameStart;
        if (!best || span < best.span) best = { name: t.name, span };
      }
    }
    if (best) return { name: best.name, file };
  }
  const base = basename(file).replace(/\.(xaml|axaml)\.cs$/i, '').replace(/\.(g|g\.i|cs|xaml|axaml)$/i, '').replace(/\.cs$/i, '');
  return base ? { name: base, file } : null;
}

/** Generated files that belong to `cls`: by file name first, then by a `partial class cls` text match inside generator output. */
export async function findGeneratedForClass(projectPath: string, cls: string): Promise<GeneratedFile[]> {
  const scan = await scanGenerated(projectPath);
  const hits = new Map<string, GeneratedFile>();
  for (const f of scan.files) if (nameMatchesClass(f.name, cls)) hits.set(f.path, f);
  const esc = cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b(?:partial\\s+)?(?:class|struct|record|interface)\\s+${esc}\\b`);
  let scanned = 0;
  for (const f of scan.files) {
    if (hits.has(f.path) || f.group !== 'Source generators' || f.size > CONTENT_SCAN_MAX_BYTES) continue;
    if (++scanned > CONTENT_SCAN_LIMIT) break;
    try { if (re.test(await readText(platform().fs, f.path))) hits.set(f.path, f); } catch { /* unreadable file: skip */ }
  }
  return [...hits.values()];
}

/** “Show generated code for this partial class” (CommunityToolkit [ObservableProperty]/[RelayCommand], WPF InitializeComponent …). */
export async function showGeneratedForClass(): Promise<void> {
  const c = classAtCursor();
  if (!c) { notify({ kind: 'info', title: 'Place the caret inside a C# class first', timeoutMs: 3000 }); return; }
  const project = projectForFile(c.file) ?? listProjectModels()[0];
  if (!project) { notify({ kind: 'warning', title: 'No project found for this file', timeoutMs: 3000 }); return; }
  const files = await findGeneratedForClass(project.path, c.name);
  if (files.length === 0) {
    notify({ kind: 'info', title: `No generated files for “${c.name}”`, message: 'Build the project first. Source-generator output is only on disk when “Emit generated files” is on (Tools ▸ Generated Sources).', timeoutMs: 7000 });
    return;
  }
  if (files.length === 1) { await EditorService.openFile(files[0].path); return; }
  const id = await chooseDialog({ title: `Generated code for ${c.name}`, options: files.map((f) => ({ id: f.path, label: f.name, detail: `${f.group} · ${f.rel}` })) });
  if (id) await EditorService.openFile(id);
}
