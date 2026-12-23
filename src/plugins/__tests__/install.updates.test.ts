import { describe, expect, it } from 'vitest';
import { mergeRegistries, type LoadedRegistry } from '../catalog/client';
import { parseRegistryPlugin } from '../catalog/registry';
import { AUTO_CHECK_INTERVAL_MS, computeUpdates, findRecommendations, parseMarketplaceState, shouldAutoCheck, silentUpdateConfirm } from '../install/updates';
import type { ConsentRequest } from '../install/pipeline';
import { rawEntry } from './catalogFixtures';

function items(entries: Record<string, unknown>[], registry = { id: 'official', name: 'Official', url: 'https://x.test/i.json', enabled: true, trusted: true }) {
  const loaded: LoadedRegistry = { source: registry, origin: 'network', warnings: [], generatedAt: 0, fetchedAt: 0, plugins: entries.map((e) => parseRegistryPlugin(e).plugin!) };
  return mergeRegistries([loaded]);
}
const withVersions = (versions: string[], over: Record<string, unknown> = {}, perVersion: Record<string, unknown> = {}): Record<string, unknown> => {
  const base = rawEntry(over) as { versions: Record<string, unknown>[] };
  base.versions = versions.map((v) => ({ ...base.versions[0], version: v, ...perVersion }));
  return { ...base, latest: versions[versions.length - 1] };
};

describe('computeUpdates', () => {
  const installed = (over = {}) => [{ id: 'acme.demo', version: '1.0.0', pinned: false, source: 'registry', ...over }];
  it('reports a newer compatible version', () => {
    const u = computeUpdates(installed(), items([withVersions(['1.0.0', '1.0.1'])]), '0.0.20');
    expect(u).toMatchObject([{ id: 'acme.demo', installedVersion: '1.0.0', latestVersion: '1.0.1', key: 'acme.demo', registryId: 'official' }]);
  });
  it('nothing when up to date or when the registry is older', () => {
    expect(computeUpdates(installed({ version: '1.0.1' }), items([withVersions(['1.0.0', '1.0.1'])]), '0.0.20')).toEqual([]);
    expect(computeUpdates(installed({ version: '2.0.0' }), items([withVersions(['1.0.0', '1.0.1'])]), '0.0.20')).toEqual([]);
  });
  it('skips pinned, file-installed, dev-folder and unknown plugins', () => {
    const catalog = items([withVersions(['1.0.0', '1.0.1'])]);
    expect(computeUpdates(installed({ pinned: true }), catalog, '0.0.20')).toEqual([]);
    expect(computeUpdates(installed({ source: 'file' }), catalog, '0.0.20')).toEqual([]);
    expect(computeUpdates(installed({ source: 'dev-folder' }), catalog, '0.0.20')).toEqual([]);
    expect(computeUpdates(installed({ id: 'other.thing' }), catalog, '0.0.20')).toEqual([]);
  });
  it('ignores versions that need a newer app', () => {
    const e = withVersions(['1.0.0', '1.1.0'], {}, {});
    (e.versions as Record<string, unknown>[])[0]!.engines = { kekenik: '^0.0.20', api: 1 };
    (e.versions as Record<string, unknown>[])[1]!.engines = { kekenik: '^9.0.0', api: 1 };
    expect(computeUpdates(installed(), items([e]), '0.0.20')).toEqual([]);
  });
  it('lists permissions that the update adds', () => {
    const e = withVersions(['1.0.0', '1.0.1'], {}, { kind: 'code', permissions: ['workspace.read', 'workspace.write'] });
    const u = computeUpdates(installed({ consent: { permissions: ['workspace.read'] } }), items([e]), '0.0.20');
    expect(u[0]!.addedPermissions).toEqual(['workspace.write']);
  });
  it('the first registry that has the id wins (no silent override by a later one)', () => {
    const a = items([withVersions(['1.0.0', '1.0.1'])]);
    const b = items([withVersions(['1.0.0', '5.0.0'])], { id: 'mine', name: 'Mine', url: 'x', enabled: true, trusted: false });
    const u = computeUpdates(installed(), [...a, ...b.map((i) => ({ ...i, key: `${i.plugin.id}@mine` }))], '0.0.20');
    expect(u[0]!.latestVersion).toBe('1.0.1');
  });
});

describe('shouldAutoCheck', () => {
  const now = 1_000_000_000_000;
  it('respects the switch', () => expect(shouldAutoCheck({ enabled: false, lastCheckAt: undefined, now })).toBe(false));
  it('first run is due', () => expect(shouldAutoCheck({ enabled: true, lastCheckAt: undefined, now })).toBe(true));
  it('not before 24 h', () => expect(shouldAutoCheck({ enabled: true, lastCheckAt: now - AUTO_CHECK_INTERVAL_MS + 1000, now })).toBe(false));
  it('due after 24 h', () => expect(shouldAutoCheck({ enabled: true, lastCheckAt: now - AUTO_CHECK_INTERVAL_MS, now })).toBe(true));
  it('a last check in the future (clock skew) counts as due', () => expect(shouldAutoCheck({ enabled: true, lastCheckAt: now + 5 * AUTO_CHECK_INTERVAL_MS, now })).toBe(true));
});

describe('silentUpdateConfirm', () => {
  const req = (over: Partial<ConsentRequest>): ConsentRequest => ({
    plugin: parseRegistryPlugin(rawEntry()).plugin!,
    version: parseRegistryPlugin(rawEntry()).plugin!.versions[0]!,
    pkg: {},
    bytes: new Uint8Array(),
    signature: 'none',
    addedPermissions: [],
    ...over,
  });
  it('approves updates that add no permission', () => {
    expect(silentUpdateConfirm(req({ existing: { id: 'acme.demo', version: '1.0.0', status: 'active' } }))).toEqual({ consent: [] });
  });
  it('never silently installs something new or with new permissions', () => {
    expect(silentUpdateConfirm(req({}))).toBeNull();
    expect(silentUpdateConfirm(req({ existing: { id: 'acme.demo', version: '1.0.0', status: 'active' }, addedPermissions: ['workspace.write'] }))).toBeNull();
  });
});

describe('marketplace state file', () => {
  it('parses defensively', () => {
    expect(parseMarketplaceState(null)).toEqual({ dismissedRecommendations: [], dismissedEnable: [] });
    expect(parseMarketplaceState('{broken')).toEqual({ dismissedRecommendations: [], dismissedEnable: [] });
    expect(parseMarketplaceState(JSON.stringify({ lastUpdateCheckAt: 5, dismissedRecommendations: ['.abc', 7, null], dismissedEnable: 'x' }))).toEqual({ lastUpdateCheckAt: 5, dismissedRecommendations: ['.abc'], dismissedEnable: [] });
  });
});

describe('recommendations', () => {
  const catalog = items([
    rawEntry({ id: 'acme.abc', displayName: 'ABC', recommendations: { fileExtensions: ['.abc'], fileNames: ['abcfile'] } }),
    rawEntry({ id: 'acme.old', displayName: 'Old', recommendations: { fileExtensions: ['.abc'] }, deprecated: { reason: 'gone' } }),
  ]);
  const none = new Set<string>();
  it('matches by extension (case-insensitive) and by file name', () => {
    expect(findRecommendations(catalog, 'C:/p/Test.ABC', { installed: none, dismissed: none }).map((r) => [r.plugin.id, r.trigger])).toEqual([['acme.abc', '.abc']]);
    expect(findRecommendations(catalog, 'C:/p/AbcFile', { installed: none, dismissed: none })[0]!.trigger).toBe('abcfile');
  });
  it('never suggests deprecated, installed or dismissed plugins', () => {
    expect(findRecommendations(catalog, 'a.abc', { installed: new Set(['acme.abc']), dismissed: none })).toEqual([]);
    expect(findRecommendations(catalog, 'a.abc', { installed: none, dismissed: new Set(['.abc']) })).toEqual([]);
  });
  it('no match for other files', () => {
    expect(findRecommendations(catalog, 'a.txt', { installed: none, dismissed: none })).toEqual([]);
  });
});
