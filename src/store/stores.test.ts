import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOT_KEY } from '@/core/lib/bootMirror';
import { pageRepo } from '@/core/repo/pageRepo';
import { SETTING_KEYS, settingsRepo } from '@/core/repo/settingsRepo';
import { useSettingsStore } from './settingsStore';
import { useUiStore } from './uiStore';
import { useWorkspaceStore } from './workspaceStore';

const ws = () => useWorkspaceStore.getState();
const live = () => Object.values(ws().pages).filter((p) => p.archivedAt === null);

beforeEach(async () => {
  useWorkspaceStore.setState({ pages: {}, status: 'idle', firstRunPageId: null });
  useSettingsStore.setState({ language: 'en' });
  useUiStore.setState({ toasts: [], expanded: {}, renamingId: null });
  await pageRepo.clear();
  await settingsRepo.clear();
  localStorage.clear();
});

describe('workspaceStore: loading & seeding', () => {
  it('seeds a Welcome page (with sub-pages) once, in the active language', async () => {
    await ws().load();
    expect(ws().status).toBe('ready');
    const titles = Object.values(ws().pages).map((p) => p.title);
    expect(titles).toContain('Welcome to Daftar');
    expect(titles).toHaveLength(3);
    expect(ws().firstRunPageId).not.toBeNull();
    expect(await pageRepo.listAll()).toHaveLength(3);

    // Reloading must not seed again, even if the user deleted everything.
    for (const page of Object.values(ws().pages)) ws().deletePermanently(page.id);
    await ws().settled();
    useWorkspaceStore.setState({ pages: {}, status: 'idle' });
    await ws().load();
    expect(Object.keys(ws().pages)).toHaveLength(0);
  });

  it('seeds Persian content when the language is fa', async () => {
    useSettingsStore.setState({ language: 'fa' });
    await ws().load();
    expect(Object.values(ws().pages).map((p) => p.title)).toContain('به دفتر خوش آمدید');
  });
});

describe('workspaceStore: operations persist', () => {
  beforeEach(async () => {
    await ws().load();
    for (const page of Object.values(ws().pages)) ws().deletePermanently(page.id);
    await ws().settled();
    useUiStore.setState({ toasts: [] });
  });

  it('creates nested pages, orders them, and persists atomically', async () => {
    const a = ws().createPage(null, { title: 'A' });
    const b = ws().createPage(null, { title: 'B' });
    const child = ws().createPage(a.id, { title: 'A1' });
    expect(a.order < b.order).toBe(true);
    expect(child.parentId).toBe(a.id);
    expect(useUiStore.getState().expanded[a.id]).toBe(true);
    await ws().settled();
    expect((await pageRepo.listAll()).map((p) => p.title).sort()).toEqual(['A', 'A1', 'B']);
  });

  it('debounces renames (one write) and flushes on settled()', async () => {
    const page = ws().createPage(null, { title: 'x' });
    await ws().settled();
    const patch = vi.spyOn(pageRepo, 'patch');
    ws().renamePage(page.id, 'N');
    ws().renamePage(page.id, 'Ne');
    ws().renamePage(page.id, 'New');
    expect(ws().pages[page.id]?.title).toBe('New'); // optimistic, instant
    expect(patch).not.toHaveBeenCalled(); // still debounced
    await ws().settled();
    expect(patch).toHaveBeenCalledTimes(1);
    expect((await pageRepo.get(page.id))?.title).toBe('New');
  });

  it('moves with a single changed record and rejects cycles with a toast', async () => {
    const a = ws().createPage(null, { title: 'A' });
    const a1 = ws().createPage(a.id, { title: 'A1' });
    const b = ws().createPage(null, { title: 'B' });
    await ws().settled();

    const put = vi.spyOn(pageRepo, 'putMany');
    expect(ws().movePage(b.id, a1.id, 0)).toBe(true);
    await ws().settled();
    expect(put).toHaveBeenLastCalledWith([expect.objectContaining({ id: b.id, parentId: a1.id })]);

    expect(ws().movePage(a.id, b.id, 0)).toBe(false); // b is now a descendant of a
    expect(ws().pages[a.id]?.parentId).toBeNull();
    expect(useUiStore.getState().toasts.at(-1)?.key).toBe('toast.moveInvalid');
  });

  it('duplicates deeply, archives with descendants, restores, deletes permanently', async () => {
    const a = ws().createPage(null, { title: 'A' });
    ws().createPage(a.id, { title: 'A1' });
    const copyId = ws().duplicatePage(a.id);
    expect(copyId).not.toBeNull();
    expect(
      live()
        .map((p) => p.title)
        .sort(),
    ).toEqual(['A', 'A (copy)', 'A1', 'A1']);

    ws().archivePage(a.id);
    expect(
      live()
        .map((p) => p.title)
        .sort(),
    ).toEqual(['A (copy)', 'A1']);
    await ws().settled();
    expect((await pageRepo.listAll()).filter((p) => p.archivedAt !== null)).toHaveLength(2);

    ws().restorePage(a.id);
    expect(live()).toHaveLength(4);

    ws().deletePermanently(a.id);
    await ws().settled();
    expect(await pageRepo.listAll()).toHaveLength(2);
  });

  it('toggles favorite and icon', async () => {
    const page = ws().createPage(null, { title: 'F' });
    ws().toggleFavorite(page.id);
    ws().setIcon(page.id, '🔥');
    await ws().settled();
    expect(await pageRepo.get(page.id)).toMatchObject({ isFavorite: true, icon: '🔥' });
  });

  it('rolls back the optimistic update and toasts when persistence fails', async () => {
    const page = ws().createPage(null, { title: 'Keep' });
    await ws().settled();
    vi.spyOn(pageRepo, 'putMany').mockRejectedValueOnce(new Error('quota'));
    ws().toggleFavorite(page.id);
    expect(ws().pages[page.id]?.isFavorite).toBe(true); // optimistic
    await ws().settled();
    expect(ws().pages[page.id]?.isFavorite).toBe(false); // rolled back
    expect(useUiStore.getState().toasts.at(-1)).toMatchObject({
      key: 'toast.persistFailed',
      tone: 'danger',
    });
  });

  it('rolls back a failed create (the page disappears again)', async () => {
    vi.spyOn(pageRepo, 'putMany').mockRejectedValueOnce(new Error('quota'));
    const page = ws().createPage(null, { title: 'Ghost' });
    expect(ws().pages[page.id]).toBeDefined();
    await ws().settled();
    expect(ws().pages[page.id]).toBeUndefined();
  });
});

describe('settingsStore', () => {
  it('applies preferences to <html> instantly and persists them (IndexedDB + boot mirror)', async () => {
    useSettingsStore.getState().update('language', 'en');
    useSettingsStore.getState().update('theme', 'dark');
    useSettingsStore.getState().update('accent', 'rose');
    useSettingsStore.getState().update('density', 'compact');
    const root = document.documentElement;
    expect(root.lang).toBe('en');
    expect(root.dir).toBe('ltr');
    expect(root.dataset['theme']).toBe('dark');
    expect(root.dataset['accent']).toBe('rose');
    expect(root.dataset['density']).toBe('compact');

    useSettingsStore.getState().update('language', 'fa');
    expect(root.dir).toBe('rtl');

    await vi.waitFor(async () => {
      expect(await settingsRepo.get(SETTING_KEYS.prefs)).toMatchObject({
        language: 'fa',
        theme: 'dark',
      });
    });
    expect(JSON.parse(localStorage.getItem(BOOT_KEY) ?? '{}')).toMatchObject({
      language: 'fa',
      accent: 'rose',
    });
  });

  it('hydrates from IndexedDB and ignores corrupt values', async () => {
    await settingsRepo.set(SETTING_KEYS.prefs, { language: 'fa', theme: 'neon', digits: 'latin' });
    await useSettingsStore.getState().hydrate();
    const state = useSettingsStore.getState();
    expect(state.language).toBe('fa');
    expect(state.digits).toBe('latin');
    expect(state.theme).not.toBe('neon');
  });

  it('rolls back a preference when persisting fails', async () => {
    useSettingsStore.setState({ calendar: 'jalali' });
    vi.spyOn(settingsRepo, 'set').mockRejectedValueOnce(new Error('nope'));
    useSettingsStore.getState().update('calendar', 'gregorian');
    expect(useSettingsStore.getState().calendar).toBe('gregorian');
    await vi.waitFor(() => expect(useSettingsStore.getState().calendar).toBe('jalali'));
  });
});

describe('uiStore', () => {
  it('clamps the sidebar width to 220–420 and mirrors it for first paint', () => {
    useUiStore.getState().setSidebarWidth(9999);
    expect(useUiStore.getState().sidebarWidth).toBe(420);
    useUiStore.getState().setSidebarWidth(10);
    expect(useUiStore.getState().sidebarWidth).toBe(220);
    expect(JSON.parse(localStorage.getItem(BOOT_KEY) ?? '{}')).toMatchObject({ sidebarWidth: 220 });
  });

  it('keeps at most four toasts and re-announces identical messages', () => {
    const ui = useUiStore.getState();
    for (let i = 0; i < 6; i++) ui.pushToast({ key: 'toast.persistFailed', tone: 'danger' });
    expect(useUiStore.getState().toasts).toHaveLength(4);
    ui.announce('same');
    const first = useUiStore.getState().announcement.n;
    ui.announce('same');
    expect(useUiStore.getState().announcement.n).toBe(first + 1);
  });
});
