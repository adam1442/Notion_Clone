import { create } from 'zustand';
import { confirmDialog } from '../dialogs';
import { notify } from '@/state/notifications.store';
import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting } from '@/features/settings/api';
import { useProjects } from '../projectStore';
import { editProjectFile } from '../msbuildxml/io';
import { loadProjectContext, originOf, type ProjectContext, type PropOrigin } from '../msbuildxml/provenance';
import { joinList, splitList } from './fields';

interface PropsState {
  path?: string;
  page: string;
  search: string;
  ctx?: ProjectContext;
  loading: boolean;
  /** property → new value (null = remove from this file). */
  draft: Record<string, string | null>;
  open(path: string, page?: string): void;
  setPage(page: string): void;
  setSearch(s: string): void;
  setDraft(prop: string, value: string | null | undefined): void;
  revert(): void;
  reload(): Promise<void>;
  apply(): Promise<boolean>;
  viewXml(prop?: string): void;
}

export const usePropsEditor = create<PropsState>((set, get) => ({
  page: 'application',
  search: '',
  loading: false,
  draft: {},
  open(path, page) {
    set((s) => ({ path, page: page ?? (s.path === path ? s.page : 'application'), draft: s.path === path ? s.draft : {}, search: '' }));
    void get().reload();
  },
  setPage: (page) => set({ page }),
  setSearch: (search) => set({ search }),
  setDraft(prop, value) {
    set((s) => {
      const draft = { ...s.draft };
      if (value === undefined) delete draft[prop]; else draft[prop] = value;
      return { draft };
    });
  },
  revert: () => set({ draft: {} }),
  async reload() {
    const path = get().path;
    if (!path) return;
    set({ loading: true });
    try {
      const ctx = await loadProjectContext(path);
      if (get().path === path) set({ ctx, loading: false });
    } catch {
      set({ loading: false });
    }
  },
  async apply() {
    const { path, draft, ctx } = get();
    if (!path || !ctx) return false;
    const entries = Object.entries(draft);
    if (!entries.length) return true;
    const inherited = entries.filter(([k, v]) => v !== null && !k.startsWith('@') && originOf(ctx, k).source === 'props').map(([k]) => k);
    if (inherited.length && getSetting<boolean>('project.confirmBeforeEdit')) {
      const ok = await confirmDialog({ title: 'Override inherited values?', message: `${inherited.join(', ')} ${inherited.length > 1 ? 'are' : 'is'} defined in Directory.Build.props. This writes an override into the project file only; other projects keep the inherited value.`, confirmLabel: 'Override here' });
      if (!ok) return false;
    }
    const r = await editProjectFile(path, 'Edit project properties', (ed) => {
      for (const [k, v] of entries) {
        if (k === '@tfms') {
          const list = splitList(v ?? '');
          if (list.length === 0) continue;
          const single = list.length === 1;
          const a = ed.setProperty(single ? 'TargetFramework' : 'TargetFrameworks', joinList(list));
          if (!a.ok) return a;
          const b = ed.removeProperty(single ? 'TargetFrameworks' : 'TargetFramework');
          if (!b.ok) return b;
          continue;
        }
        const res = v === null ? ed.removeProperty(k) : ed.setProperty(k, v);
        if (!res.ok) return res;
      }
      return { ok: true, changed: true };
    });
    if (!r.ok) { notify({ kind: 'error', title: 'Project Properties', message: r.error ?? 'The change could not be written.' }); return false; }
    set({ draft: {} });
    await get().reload();
    return true;
  },
  viewXml(prop) {
    const { path, ctx } = get();
    if (!path) return;
    const target = prop ? ctx?.editor.properties().find((p) => p.name.toLowerCase() === prop.toLowerCase()) : undefined;
    void EditorService.openFile(path, target ? { line: ctx?.editor.lineOf(target.node) ?? 1, column: 1 } : {});
  },
}));

/** Value shown in a field: draft, then this file, then inherited, then SDK default. */
export function effectiveValue(ctx: ProjectContext | undefined, draft: Record<string, string | null>, prop: string): { value: string | undefined; origin: PropOrigin } {
  if (!ctx) return { value: undefined, origin: { source: 'unset' } };
  const origin = originOf(ctx, prop);
  if (prop in draft) return { value: draft[prop] ?? origin.value, origin: draft[prop] === null ? { source: 'unset' } : { source: 'file' } };
  return { value: origin.value, origin };
}

export function currentTfms(ctx: ProjectContext | undefined, draft: Record<string, string | null>): string[] {
  if (!ctx) return [];
  if ('@tfms' in draft) return splitList(draft['@tfms'] ?? '');
  const multi = originOf(ctx, 'TargetFrameworks').value;
  const single = originOf(ctx, 'TargetFramework').value;
  return splitList(multi ?? single);
}

export const projectModelFor = (path: string | undefined): ReturnType<typeof useProjects.getState>['models'][string] | undefined =>
  path ? Object.values(useProjects.getState().models).find((m) => m.path === path) : undefined;
