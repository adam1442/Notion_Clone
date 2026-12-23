import { describe, expect, it } from 'vitest';
import { MAX_ICON_BYTES, parseRegistryIndex, parseRegistryPlugin, pickVersion, RegistryError, safeHttpsUrl, safeIcon, safeRelativePath } from '../catalog/registry';
import { satisfies } from '../semver';
import { indexText, rawEntry } from './catalogFixtures';

describe('registry index parsing', () => {
  it('parses a valid index', () => {
    const idx = parseRegistryIndex(indexText([rawEntry()]));
    expect(idx.plugins).toHaveLength(1);
    expect(idx.plugins[0]!.id).toBe('acme.demo');
    expect(idx.plugins[0]!.versions[0]!.publishedAt).toBe(Date.UTC(2026, 0, 1));
    expect(idx.warnings).toEqual([]);
  });

  it('rejects HTML (captive portal / wrong URL) with a readable message', () => {
    expect(() => parseRegistryIndex('<!DOCTYPE html><html>404</html>')).toThrow(/HTML/);
  });

  it('rejects invalid JSON, non-objects and unknown schemas', () => {
    expect(() => parseRegistryIndex('{nope')).toThrow(RegistryError);
    expect(() => parseRegistryIndex('[]')).toThrow(/object/);
    expect(() => parseRegistryIndex(JSON.stringify({ schema: 2, plugins: [] }))).toThrow(/schema/);
  });

  it('ignores unknown fields', () => {
    const idx = parseRegistryIndex(indexText([rawEntry({ mystery: { a: 1 }, stats: { downloads: 3 } })], { extra: true }));
    expect(idx.plugins).toHaveLength(1);
    expect(idx.plugins[0]).not.toHaveProperty('mystery');
  });

  it('skips a bad plugin but keeps the good ones', () => {
    const idx = parseRegistryIndex(indexText([rawEntry({ id: 'Bad Id' }), rawEntry({ id: 'ok.one', displayName: 'One' }), 42, null, { id: 'x.y' }]));
    expect(idx.plugins.map((p) => p.id)).toEqual(['ok.one']);
    expect(idx.warnings.length).toBeGreaterThanOrEqual(3);
  });

  it('skips a bad version and keeps the plugin', () => {
    const e = rawEntry();
    (e.versions as unknown[]).push({ version: '2.0.0', engines: {}, kind: 'declarative' });
    const idx = parseRegistryIndex(indexText([e]));
    expect(idx.plugins[0]!.versions.map((v) => v.version)).toEqual(['1.0.0']);
    expect(idx.warnings.join(' ')).toMatch(/2\.0\.0/);
  });

  it('drops a plugin without a usable version', () => {
    const idx = parseRegistryIndex(indexText([rawEntry({}, { sha256: 'xyz' })]));
    expect(idx.plugins).toHaveLength(0);
  });

  it('skips duplicate plugin ids and duplicate versions', () => {
    const e = rawEntry();
    (e.versions as unknown[]).push({ ...(e.versions as Record<string, unknown>[])[0] });
    const idx = parseRegistryIndex(indexText([e, rawEntry({ displayName: 'Second' })]));
    expect(idx.plugins).toHaveLength(1);
    expect(idx.plugins[0]!.versions).toHaveLength(1);
    expect(idx.warnings.join(' ')).toMatch(/duplicate/);
  });

  it('sorts versions newest first and repairs a wrong "latest"', () => {
    const e = rawEntry({ latest: '9.9.9' });
    (e.versions as unknown[]).push({ ...(e.versions as Record<string, unknown>[])[0], version: '1.2.0' });
    const p = parseRegistryIndex(indexText([e])).plugins[0]!;
    expect(p.versions.map((v) => v.version)).toEqual(['1.2.0', '1.0.0']);
    expect(p.latest).toBe('1.2.0');
  });

  it('rejects http URLs, credentials and javascript: URLs for packages', () => {
    for (const url of ['http://x.test/a.kplugin', 'https://user:pw@x.test/a.kplugin', 'javascript:alert(1)', 'ftp://x/a', '//x/a']) {
      expect(parseRegistryIndex(indexText([rawEntry({}, { url })])).plugins).toHaveLength(0);
    }
  });

  it('rejects a package size above 5 MiB and non-integer sizes', () => {
    expect(parseRegistryIndex(indexText([rawEntry({}, { size: 6 * 1024 * 1024 })])).plugins).toHaveLength(0);
    expect(parseRegistryIndex(indexText([rawEntry({}, { size: 12.5 })])).plugins).toHaveLength(0);
    expect(parseRegistryIndex(indexText([rawEntry({}, { size: 0 })])).plugins).toHaveLength(0);
  });

  it('rejects unknown permissions and malformed engines', () => {
    expect(parseRegistryIndex(indexText([rawEntry({}, { permissions: ['root.everything'] })])).plugins).toHaveLength(0);
    expect(parseRegistryIndex(indexText([rawEntry({}, { engines: { kekenik: 'not a range', api: 1 } })])).plugins).toHaveLength(0);
    expect(parseRegistryIndex(indexText([rawEntry({}, { engines: { kekenik: '^0.0.20', api: 2 } })])).plugins).toHaveLength(0);
  });

  it('normalises the hash to lower case', () => {
    const p = parseRegistryIndex(indexText([rawEntry({}, { sha256: 'AB'.repeat(32) })])).plugins[0]!;
    expect(p.versions[0]!.sha256).toBe('ab'.repeat(32));
  });

  it('allows relative package paths only for local registries and never ".."', () => {
    expect(parseRegistryIndex(indexText([rawEntry({}, { url: 'pkgs/a.kplugin' })])).plugins).toHaveLength(0);
    expect(parseRegistryIndex(indexText([rawEntry({}, { url: 'pkgs/a.kplugin' })]), { allowRelativeUrls: true }).plugins).toHaveLength(1);
    for (const url of ['../a.kplugin', 'a/../../b.kplugin', '/etc/passwd', 'C:/x.kplugin', 'a//b']) {
      expect(parseRegistryIndex(indexText([rawEntry({}, { url })]), { allowRelativeUrls: true }).plugins).toHaveLength(0);
    }
  });

  it('collects shard URLs (max 16) and tolerates a non-array plugins field', () => {
    const idx = parseRegistryIndex(JSON.stringify({ schema: 1, plugins: 'nope', indexes: Array.from({ length: 40 }, (_, i) => `s${i}.json`) }));
    expect(idx.shards).toHaveLength(16);
    expect(idx.plugins).toEqual([]);
    expect(idx.warnings.join(' ')).toMatch(/not an array/);
  });

  it('keeps only known categories and caps keyword lists', () => {
    const p = parseRegistryIndex(indexText([rawEntry({ categories: ['Languages', 'Nonsense'], keywords: Array.from({ length: 50 }, (_, i) => `k${i}`) })])).plugins[0]!;
    expect(p.categories).toEqual(['Languages']);
    expect(p.keywords).toHaveLength(20);
  });

  it('parses deprecated / replacedBy and recommendations', () => {
    const p = parseRegistryIndex(
      indexText([rawEntry({ deprecated: { reason: 'Unmaintained', replacedBy: 'acme.better' }, recommendations: { fileExtensions: ['XYZ', '.abc'], fileNames: ['Makefile.INC'] } })]),
    ).plugins[0]!;
    expect(p.deprecated).toEqual({ reason: 'Unmaintained', replacedBy: 'acme.better' });
    expect(p.recommendations).toEqual({ fileExtensions: ['.xyz', '.abc'], fileNames: ['makefile.inc'] });
  });

  it('handles Persian display names', () => {
    const p = parseRegistryIndex(indexText([rawEntry({ displayName: 'هایلایت شیدر', description: 'پشتیبانی از زبان' })])).plugins[0]!;
    expect(p.displayName).toBe('هایلایت شیدر');
  });

  it('a single plugin file (registry/plugins/<id>.json) parses with parseRegistryPlugin', () => {
    const { plugin, warnings } = parseRegistryPlugin(rawEntry());
    expect(plugin?.id).toBe('acme.demo');
    expect(warnings).toEqual([]);
  });
});

describe('url / icon helpers', () => {
  it('safeHttpsUrl', () => {
    expect(safeHttpsUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(safeHttpsUrl('http://example.com/a')).toBeUndefined();
    expect(safeHttpsUrl('https://' + 'a'.repeat(3000))).toBeUndefined();
    expect(safeHttpsUrl(42)).toBeUndefined();
  });
  it('safeRelativePath', () => {
    expect(safeRelativePath('./a/b.kplugin')).toBe('a/b.kplugin');
    expect(safeRelativePath('a\\b.kplugin')).toBe('a/b.kplugin');
    expect(safeRelativePath('')).toBeUndefined();
  });
  it('safeIcon accepts small data URIs and https, rejects oversized or non-image data', () => {
    expect(safeIcon('data:image/svg+xml;utf8,<svg/>')).toBeDefined();
    expect(safeIcon('data:text/html;base64,AAAA')).toBeUndefined();
    expect(safeIcon(`data:image/png;base64,${'A'.repeat(MAX_ICON_BYTES * 2)}`)).toBeUndefined();
    expect(safeIcon('https://example.com/i.svg')).toBeDefined();
    expect(safeIcon('http://example.com/i.svg')).toBeUndefined();
  });
});

describe('pickVersion', () => {
  const plugin = parseRegistryIndex(
    indexText([
      (() => {
        const e = rawEntry({ latest: '2.0.0' });
        (e.versions as unknown[]).push(
          { ...(e.versions as Record<string, unknown>[])[0], version: '2.0.0', engines: { kekenik: '^1.0.0', api: 1 } },
          { ...(e.versions as Record<string, unknown>[])[0], version: '1.5.0', minAppVersion: '0.0.50' },
        );
        return e;
      })(),
    ]),
  ).plugins[0]!;

  it('prefers latest when compatible, otherwise the newest compatible version', () => {
    expect(pickVersion(plugin, '1.2.0', { satisfies }).version?.version).toBe('2.0.0');
    expect(pickVersion(plugin, '0.0.20', { satisfies }).version?.version).toBe('1.0.0');
  });
  it('explains incompatibility', () => {
    expect(pickVersion(plugin, '5.0.0', { satisfies }).reason).toMatch(/needs Kekenik Code/);
  });
  it('honours pins', () => {
    expect(pickVersion(plugin, '0.0.20', { satisfies, pinned: '1.0.0' }).version?.version).toBe('1.0.0');
    expect(pickVersion(plugin, '0.0.20', { satisfies, pinned: '2.0.0' }).reason).toMatch(/needs/);
    expect(pickVersion(plugin, '0.0.20', { satisfies, pinned: '7.7.7' }).reason).toMatch(/not listed/);
  });
});
