// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginRecord } from '@/plugins';
import { makeRecord } from './helpers';
import { createFakeSource } from './fakeSource';

const hoisted = vi.hoisted(() => {
  const encoder = new TextEncoder();
  const files = new Map<string, string>();
  const host = {
    readAsset: async (id: string, path: string): Promise<Uint8Array> => {
      const text = files.get(`${id}:${path}`);
      if (text === undefined) throw new Error('missing');
      return encoder.encode(text);
    },
    enable: async (_id: string): Promise<void> => undefined,
    disable: async (_id: string, _o?: unknown): Promise<{ disabled: boolean; dependents: string[] }> => ({ disabled: true, dependents: [] }),
    uninstall: async (_id: string, _o?: unknown): Promise<void> => undefined,
    reload: async (_id: string): Promise<void> => undefined,
    activate: async (_id: string): Promise<void> => undefined,
    get: (_id: string): unknown => undefined,
    install: async (): Promise<unknown> => ({}),
    getLog: (_id: string) => ({ snapshot: () => [], onDidAppend: () => () => undefined, clear: () => undefined }),
  };
  return { files, host };
});

vi.mock('@/plugins', async () => {
  const store = await import('@/plugins/host/store');
  return {
    ...store,
    getPluginHost: () => Promise.resolve(hoisted.host),
    inspectPluginPackage: async () => {
      throw new Error('not used');
    },
    pluginErrorCode: () => undefined,
    compareVersions: (a: string, b: string) => a.localeCompare(b),
    PERMISSIONS: ['workspace.read', 'workspace.write', 'process.spawn', 'network.registry', 'ui.statusBar', 'editor.language', 'editor.commands'],
  };
});
vi.mock('@/app/services', () => {
  const platformStub = { fs: { readDir: async () => [], readBytes: async () => new Uint8Array() }, system: { info: async () => ({ appDataDir: 'C:/data' }), openExternal: async () => undefined, revealInOsExplorer: async () => undefined }, dialog: { pickFile: async () => null } };
  return { platform: () => platformStub, platformReady: Promise.resolve(platformStub) };
});

import { usePluginStore } from '@/plugins/host/store';
import { useNotifications } from '@/state/notifications.store';
import { DialogHost } from '@/features/project/dialogs';
import { InstalledTab } from '../InstalledTab';
import { MarketplaceTab } from '../MarketplaceTab';
import { PluginsPage } from '../PluginsPage';
import { registerCatalogSource } from '../catalog';
import { setUi, usePluginUi } from '../store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
class StubResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = StubResizeObserver;

let root: Root | null = null;
let container: HTMLElement;

async function mount(element: ReactElement): Promise<void> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(createElement('div', null, element, createElement(DialogHost)));
  });
}
const flush = (ms = 0): Promise<void> => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const q = <T extends Element = HTMLElement>(sel: string): T | null => document.querySelector<T>(sel);
const qa = (sel: string): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(sel));
const click = (el: Element | null): Promise<void> => act(async () => { el?.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
async function type(el: HTMLInputElement, value: string): Promise<void> {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const key = (el: Element, k: string): Promise<void> => act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });

const alpha = makeRecord({ manifest: { id: 'acme.alpha', displayName: 'Alpha Tools', publisher: 'Acme', description: 'First plugin' }, installedAt: 10 });
const beta = makeRecord({ manifest: { id: 'acme.beta', displayName: 'Beta Lint', publisher: 'Acme', description: 'Second plugin', preview: true }, enabled: false, status: 'disabled', installedAt: 20 });
const core = makeRecord({ manifest: { id: 'kekenik.core', displayName: 'Core Editor', publisher: 'Kekenik', kind: 'builtin', core: true, description: 'Always on' } });

function setPlugins(list: PluginRecord[]): void {
  act(() => usePluginStore.setState({ plugins: list, ready: true }));
}

beforeEach(() => {
  hoisted.files.clear();
  usePluginStore.setState({ plugins: [], ready: true });
  hoisted.host.enable = async () => undefined;
  usePluginUi.setState({ tab: 'installed', detailTab: 'details', selectedId: null, query: '', showBuiltin: true, pending: {}, working: new Set(), updates: [], verifiedPublishers: new Set(), revealRequest: 0 });
  useNotifications.setState({ items: [], history: [] });
  URL.createObjectURL = () => 'blob:test/1';
  URL.revokeObjectURL = () => undefined;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  container?.remove();
  document.body.innerHTML = '';
});

describe('Installed tab', () => {
  it('lists plugins as options with badges, a switch, and a lock for core built-ins', async () => {
    setPlugins([alpha, beta, core]);
    await mount(createElement(InstalledTab));
    const options = qa('[role=option]');
    expect(options).toHaveLength(3);
    const names = options.map((o) => o.querySelector('.pm-name')?.textContent);
    expect(names).toEqual(['Alpha Tools', 'Beta Lint', 'Core Editor']);
    expect(options[1].textContent).toContain('Preview');
    expect(options[1].textContent).toContain('Disabled');
    expect(options[2].textContent).toContain('Built-in');
    expect(options[2].querySelector('[role=switch]')).toBeNull();
    expect(options[2].querySelector('.pm-lock')?.getAttribute('aria-label')).toContain('cannot be disabled');
    expect(options[0].querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true');
    expect(options[1].querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false');
  });

  it('shows an initials tile when the icon cannot be loaded', async () => {
    setPlugins([alpha]);
    await mount(createElement(InstalledTab));
    await flush();
    expect(q('.pm-row .pm-tile')?.textContent).toBe('AT');
  });

  it('filters with the query language and mirrors it as chips', async () => {
    setPlugins([alpha, beta, core]);
    await mount(createElement(InstalledTab));
    await type(q<HTMLInputElement>('input[type=search]')!, '@disabled');
    expect(qa('[role=option] .pm-name').map((n) => n.textContent)).toEqual(['Beta Lint']);
    expect(q('.pm-chips')?.textContent).toContain('@disabled');
    await click(q('.pm-chip-x'));
    expect(qa('[role=option]')).toHaveLength(3);
  });

  it('hides built-ins with the toggle and counts groups', async () => {
    setPlugins([alpha, beta, core]);
    await mount(createElement(InstalledTab));
    const builtinGroup = qa('.pm-group').find((b) => b.textContent?.startsWith('Built-in'));
    expect(builtinGroup?.textContent).toContain('1');
    act(() => setUi({ showBuiltin: false }));
    await flush();
    expect(qa('[role=option]')).toHaveLength(2);
  });

  it('flips the switch immediately and rolls back with a toast when the host fails', async () => {
    let rejectEnable: (e: Error) => void = () => undefined;
    hoisted.host.enable = () => new Promise<void>((_, reject) => { rejectEnable = reject; });
    setPlugins([alpha, beta]);
    await mount(createElement(InstalledTab));
    const sw = (): HTMLElement => qa('[role=option]')[1].querySelector<HTMLElement>('[role=switch]')!;
    await click(sw());
    expect(sw().getAttribute('aria-checked')).toBe('true');
    expect(qa('[role=option]')[1].querySelector('.pm-spin')).not.toBeNull();
    await act(async () => rejectEnable(new Error('boom')));
    await flush();
    expect(sw().getAttribute('aria-checked')).toBe('false');
    expect(useNotifications.getState().history[0]?.kind).toBe('error');
    expect(useNotifications.getState().history[0]?.message).toBe('boom');
  });

  it('toggles with Space and opens the uninstall dialog with Delete', async () => {
    const enable = vi.fn(async () => undefined);
    hoisted.host.enable = enable;
    setPlugins([alpha, beta]);
    await mount(createElement(InstalledTab));
    const list = q('[role=listbox]')!;
    await key(list, 'ArrowDown');
    await key(list, ' ');
    expect(enable).toHaveBeenCalledWith('acme.beta');
    await key(list, 'Delete');
    await flush();
    expect(q('[role=dialog]')?.textContent).toContain('Uninstall “Beta Lint”?');
    expect(q('[role=dialog]')?.textContent).toContain('Also delete the plugin’s data');
    await click(qa('[role=dialog] .btn').find((b) => b.textContent === 'Cancel') ?? null);
    await flush();
    expect(q('[role=dialog]')).toBeNull();
  });

  it('does not allow Delete on built-in plugins', async () => {
    setPlugins([core]);
    await mount(createElement(InstalledTab));
    await key(q('[role=listbox]')!, 'Delete');
    await flush();
    expect(q('[role=dialog]')).toBeNull();
  });

  it('focuses the search box with "/" and clears it with Escape', async () => {
    setPlugins([alpha]);
    await mount(createElement(InstalledTab));
    await key(q('[role=listbox]')!, '/');
    const input = q<HTMLInputElement>('input[type=search]')!;
    expect(document.activeElement).toBe(input);
    await type(input, 'zzz');
    expect(q('.pm-empty')?.textContent).toContain('No plugins match');
    await key(input, 'Escape');
    expect(input.value).toBe('');
  });

  it('shows the README of the selected plugin safely', async () => {
    hoisted.files.set('acme.alpha:README.md', '# Alpha\n\nHello **world** <script>alert(1)</script> [bad](javascript:alert(1))');
    setPlugins([alpha]);
    await mount(createElement(InstalledTab));
    await flush();
    expect(q('.md h1')?.textContent).toBe('Alpha');
    expect(q('.md script')).toBeNull();
    expect(q('.md a[href^="javascript"]')).toBeNull();
    expect(q('.md-link-blocked')).not.toBeNull();
  });

  it('shows features generated from the manifest and the dependencies tab', async () => {
    const withFeatures = makeRecord({ manifest: { id: 'acme.feat', displayName: 'Feat', extensionDependencies: { 'acme.alpha': '^1.0.0' }, contributes: { languages: [{ id: 'glsl', label: 'GLSL', extensions: ['.glsl'] }] } } });
    setPlugins([alpha, withFeatures]);
    usePluginUi.setState({ selectedId: 'acme.feat' });
    await mount(createElement(InstalledTab));
    await click(q('#pm-tab-features'));
    expect(q('#pm-tabpanel')?.textContent).toContain('GLSL');
    expect(q('#pm-tabpanel')?.textContent).toContain('.glsl');
    await click(q('#pm-tab-dependencies'));
    expect(q('#pm-tabpanel')?.textContent).toContain('acme.alpha');
    expect(q('#pm-tabpanel')?.textContent).toContain('installed (1.0.0)');
  });

  it('keeps 2000 plugins virtualised', async () => {
    const many = Array.from({ length: 2000 }, (_, i) => makeRecord({ manifest: { id: `v.p${String(i).padStart(4, '0')}`, displayName: `Plugin ${String(i).padStart(4, '0')}` } }));
    setPlugins(many);
    await mount(createElement(InstalledTab));
    expect(qa('[role=option]').length).toBeLessThan(40);
    expect(qa('.pm-group').find((g) => g.textContent?.startsWith('Enabled'))?.textContent).toContain('2000');
  });

  it('reacts to host events without reopening', async () => {
    setPlugins([alpha]);
    await mount(createElement(InstalledTab));
    expect(qa('[role=option]')).toHaveLength(1);
    setPlugins([alpha, beta]);
    await flush();
    expect(qa('[role=option]')).toHaveLength(2);
  });
});

describe('Plugins page', () => {
  it('has Installed and Settings only until a catalog source is registered', async () => {
    setPlugins([alpha]);
    await mount(createElement(PluginsPage));
    expect(qa('[role=tab].pm-tab').map((t) => t.textContent)).toEqual(['Installed', 'Settings']);
    const { source } = createFakeSource();
    let handle: { dispose(): void } | undefined;
    act(() => { handle = registerCatalogSource(source); });
    expect(qa('[role=tab].pm-tab').map((t) => t.textContent)).toEqual(['Installed', 'Marketplace', 'Settings']);
    act(() => handle?.dispose());
    expect(qa('[role=tab].pm-tab').map((t) => t.textContent)).toEqual(['Installed', 'Settings']);
  });

  it('shows security settings in the Settings tab', async () => {
    await mount(createElement(PluginsPage));
    await click(qa('[role=tab].pm-tab').find((t) => t.textContent === 'Settings') ?? null);
    expect(q('.pm-settings')?.textContent).toContain('Allow code plugins');
    expect(q('.pm-settings')?.textContent).toContain('Safe mode');
  });
});

describe('Marketplace tab (fake in-memory source)', () => {
  it('shows results with categories, loads more pages and syncs the Installed state', async () => {
    const { source } = createFakeSource({ total: 75 });
    setPlugins([makeRecord({ manifest: { id: 'fake.plugin000', displayName: 'Fake Plugin 000' } })]);
    await mount(createElement(MarketplaceTab, { source }));
    await flush(10);
    expect(qa('.pm-result')).toHaveLength(30);
    expect(qa('.pm-cat').map((c) => c.textContent)).toContain('Languages 25');
    expect(qa('.pm-result')[0].textContent).toContain('Installed');
    expect(qa('.pm-result')[1].textContent).toContain('Install');
    await click(qa('.pm-more button')[0]);
    await flush(10);
    expect(qa('.pm-result')).toHaveLength(60);
    await click(qa('.pm-more button')[0]);
    await flush(10);
    expect(qa('.pm-result')).toHaveLength(75);
    expect(q('.pm-more')).toBeNull();
  });

  it('searches (debounced), filters by category and sorts', async () => {
    const { source, state } = createFakeSource({ total: 30 });
    await mount(createElement(MarketplaceTab, { source }));
    await flush(10);
    await type(q<HTMLInputElement>('input[type=search]')!, 'plugin 007');
    await flush(300);
    expect(qa('.pm-result')).toHaveLength(1);
    expect(state.searches.at(-1)?.text).toBe('plugin 007');
    await type(q<HTMLInputElement>('input[type=search]')!, '');
    await flush(300);
    await click(qa('.pm-cat').find((c) => c.textContent?.startsWith('Themes')) ?? null);
    await flush(10);
    expect(state.searches.at(-1)?.category).toBe('Themes');
    expect(qa('.pm-result')).toHaveLength(10);
  });

  it('installs with progress and can cancel', async () => {
    const { source, state } = createFakeSource({ total: 3, installDelayMs: 1000 });
    await mount(createElement(MarketplaceTab, { source }));
    await flush(10);
    await click(qa('.pm-result')[0].querySelector('button'));
    await flush();
    expect(state.installs).toEqual(['fake.plugin000']);
    expect(qa('.pm-result')[0].textContent).toContain('Downloading 50%');
    const cancel = qa('.pm-result')[0].querySelector('button')!;
    expect(cancel.textContent).toBe('Cancel');
    await click(cancel);
    await flush();
    expect(qa('.pm-result')[0].textContent).toContain('Install');
    expect(qa('.pm-result')[0].textContent).not.toContain('Downloading');
  });

  it('shows empty, error and offline states with Retry', async () => {
    const fake = createFakeSource({ total: 0 });
    await mount(createElement(MarketplaceTab, { source: fake.source }));
    await flush(10);
    expect(q('.pm-results-scroll')?.textContent).toContain('No plugins found.');
    await act(async () => root?.unmount());
    root = null;

    const failing = createFakeSource({ total: 5, failWith: new Error('HTTP 500') });
    await mount(createElement(MarketplaceTab, { source: failing.source }));
    await flush(10);
    expect(q('[role=alert]')?.textContent).toContain('returned an error');
    failing.state.failWith = null;
    await click(qa('[role=alert] button')[0]);
    await flush(10);
    expect(qa('.pm-result')).toHaveLength(5);
    await act(async () => root?.unmount());
    root = null;

    const offlineError = Object.assign(new Error('network down'), { code: 'offline' });
    const offline = createFakeSource({ total: 5, failWith: offlineError });
    await mount(createElement(MarketplaceTab, { source: offline.source }));
    await flush(10);
    expect(q('[role=alert]')?.textContent).toContain('cannot be reached');
  });
});
