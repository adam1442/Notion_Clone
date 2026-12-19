import { platform } from '@/app/services';
import { chooseDialog, confirmDialog } from '@/features/project/dialogs';
import { readFileTextSafe } from '@/features/project/msbuildxml/io';
import { dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { applyPreset, newFileFromPreset, presetEditCount, PRESETS, type Preset } from './ecPresets';
import { mergeText } from './ecModel';

/** Confirms and applies a preset through the editor's serialised write path. */
export async function applyPresetFlow(preset: Preset, apply: (fn: (t: string) => string, label?: string) => Promise<void>): Promise<void> {
  const c = presetEditCount(preset);
  const ok = await confirmDialog({
    title: `Apply preset “${preset.title}”`,
    message: `${preset.description}\n\nIt sets ${c.keys} keys in ${c.sections} section(s). Existing keys are overwritten, everything else (including comments) stays as it is. A Local History snapshot is taken first.`,
    confirmLabel: 'Apply',
  });
  if (ok) await apply((t) => applyPreset(t, preset), `Apply .editorconfig preset: ${preset.title}`);
}

/** Merges another .editorconfig file into the current one. */
export async function importFlow(apply: (fn: (t: string) => string, label?: string) => Promise<void>): Promise<void> {
  const file = await platform().dialog.pickFile({ title: 'Import settings from another .editorconfig', filters: [{ name: 'EditorConfig', extensions: ['editorconfig', '*'] }] });
  if (!file) return;
  const other = await readFileTextSafe(file);
  if (other === null) return void notify({ kind: 'error', title: 'Import', message: `Cannot read ${file}.` });
  const mode = await chooseDialog({
    title: 'Import .editorconfig',
    message: file,
    options: [{ id: 'keep', label: 'Add missing keys only', detail: 'Existing values in this file win.' }, { id: 'over', label: 'Overwrite existing values', detail: 'Values of the imported file win.' }],
    okLabel: 'Import',
  });
  if (!mode) return;
  let stats = { added: 0, changed: 0 };
  await apply((t) => { const r = mergeText(t, other, mode === 'over'); stats = r; return r.text; }, 'Import .editorconfig');
  notify({ kind: 'success', title: 'Import', message: `${stats.added} key(s) added, ${stats.changed} changed.` });
}

/** “Create .editorconfig for this solution”: writes the file next to the solution (never overwrites silently). */
export async function createForSolutionFlow(): Promise<string | null> {
  const { useProjects } = await import('@/features/project/projectStore');
  const s = useProjects.getState();
  const dir = s.solution ? dirname(s.solution.path) : s.descriptor?.rootDir;
  if (!dir) { notify({ kind: 'info', title: '.editorconfig', message: 'Open a solution, project or folder first.' }); return null; }
  const target = join(dir, '.editorconfig');
  if (await platform().fs.stat(target)) {
    notify({ kind: 'info', title: '.editorconfig', message: `${target} already exists – opening it.` });
    return target;
  }
  const id = await chooseDialog({ title: 'Create .editorconfig', message: `New file: ${target}`, options: PRESETS.map((p) => ({ id: p.id, label: p.title, detail: p.description })), okLabel: 'Create' });
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) return null;
  const text = newFileFromPreset(preset).replace(/\n/g, '\r\n');
  await platform().fs.writeBytes(target, new TextEncoder().encode(text));
  return target;
}
