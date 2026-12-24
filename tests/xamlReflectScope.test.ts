/**
 * Reflected data is replaceable: project types of a previous workspace or an old build disappear, hand-written types are
 * restored, and a slow dump of the old workspace never lands in the new one. Also: two assemblies sharing a CLR namespace.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
  files: new Map<string, string>(),
  /** dll path → { mtime, type names } */
  dlls: new Map<string, { mtime: number; types: string[] }>(),
  trusted: true,
  dumps: 0,
  gate: null as Promise<void> | null,
}));

vi.mock('@/features/xaml/preview/hostClient', () => ({ locateHost: async () => '/host/XamlPreviewHost.exe' }));
vi.mock('@/features/xaml/preview/runtimeDetect', () => ({ highestDesktopMajor: async () => 8 }));
vi.mock('@/features/resources/powerSave', () => ({ isPowerSave: () => false }));
vi.mock('@/features/trust/trustCore', () => ({ isTrusted: () => env.trusted }));
vi.mock('@/app/services', () => {
  const children = (dir: string): { name: string; path: string; kind: 'dir' | 'file'; mtimeMs: number; size: number }[] => {
    const out = new Map<string, { name: string; path: string; kind: 'dir' | 'file'; mtimeMs: number; size: number }>();
    for (const [p, d] of env.dlls) {
      if (!p.startsWith(`${dir}/`)) continue;
      const [name, ...rest] = p.slice(dir.length + 1).split('/');
      out.set(name, { name, path: `${dir}/${name}`, kind: rest.length ? 'dir' : 'file', mtimeMs: d.mtime, size: d.types.length });
    }
    return [...out.values()];
  };
  const platform = {
    system: { capabilities: { nativeFs: true }, info: async () => ({ appDataDir: '/data' }) },
    fs: {
      readDir: async (d: string) => children(d),
      mkdir: async () => undefined,
      stat: async () => ({ mtimeMs: 1, size: 1 }),
      readBytes: async (p: string) => {
        const t = env.files.get(p);
        if (t === undefined) throw new Error('missing');
        return new TextEncoder().encode(t);
      },
      writeBytes: async (p: string, b: Uint8Array) => void env.files.set(p, new TextDecoder().decode(b)),
    },
    process: {
      run: async ({ args }: { args: string[] }) => {
        env.dumps++;
        const asm = args.filter((_, i) => args[i - 1] === '--assembly');
        if (env.gate && asm.some((a) => a.startsWith('/ws/a/'))) await env.gate;
        const types = asm.length
          ? asm.flatMap((a) => env.dlls.get(a)?.types.map((name) => ({ name, ns: 'clr-namespace:Lib;assembly=Lib', base: 'Control', kind: 'control' })) ?? [])
          : [{ name: 'Button', ns: 'presentation', kind: 'control', props: { FromRuntime: { type: 'string' } } }];
        env.files.set(args[1], JSON.stringify({ types }));
        return { code: 0, stderr: '' };
      },
    },
  };
  return { platform: () => platform, platformReady: Promise.resolve(platform) };
});

import { Catalog } from '@/features/xaml/catalog/catalog';
import type { CatalogFile } from '@/features/xaml/catalog/schema';
import { clearProjectReflection, loadReflectedCatalogs } from '@/features/xaml/reflect/reflectCatalog';
import { makeService } from './checks/xaml/selfChecksService';
import { withCaret } from './checks/xaml/project/harness';

const URI = 'clr-namespace:Lib;assembly=Lib';
const base = (): Catalog => {
  const c = new Catalog();
  c.add({ types: [{ name: 'Control', ns: 'presentation', kind: 'control' }, { name: 'Button', ns: 'presentation', kind: 'control', base: 'Control', props: { Content: { type: 'object' } } }] });
  return c;
};
const libTypes = (c: Catalog): string[] => {
  const id = c.nsIdForUri(URI);
  return id ? c.typesIn(id).map((t) => t.name).sort() : [];
};

beforeEach(() => {
  env.files.clear();
  env.dlls = new Map([
    ['/ws/a/bin/Debug/net8.0/A.dll', { mtime: 1, types: ['FromA', 'AlsoA'] }],
    ['/ws/b/bin/Debug/net8.0/B.dll', { mtime: 1, types: ['FromB'] }],
  ]);
  env.trusted = true;
  env.dumps = 0;
  env.gate = null;
});

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

describe('reflected project data is replaceable', () => {
  it('a new workspace replaces the previous one', async () => {
    const c = base();
    await loadReflectedCatalogs(c, '/ws/a');
    expect(libTypes(c)).toEqual(['AlsoA', 'FromA']);
    await settle();
    await loadReflectedCatalogs(c, '/ws/b');
    expect(libTypes(c)).toEqual(['FromB']);
    expect(c.findType('FromA')).toBeUndefined();
  });

  it('a new build removes types that no longer exist', async () => {
    const c = base();
    await loadReflectedCatalogs(c, '/ws/a');
    await settle();
    env.dlls.set('/ws/a/bin/Debug/net8.0/A.dll', { mtime: 2, types: ['AlsoA'] });
    await loadReflectedCatalogs(c, '/ws/a');
    expect(libTypes(c)).toEqual(['AlsoA']);
  });

  it('nothing changed: no dump, no catalog change', async () => {
    const c = base();
    await loadReflectedCatalogs(c, '/ws/a');
    await settle();
    const [v, dumps] = [c.version, env.dumps];
    await loadReflectedCatalogs(c, '/ws/a');
    expect([c.version, env.dumps]).toEqual([v, dumps]);
  });

  it('clearing restores the hand-written types (WPF layer stays)', async () => {
    const c = base();
    const button = c.getType('presentation', 'Button')!;
    await loadReflectedCatalogs(c, '/ws/a');
    clearProjectReflection(c);
    expect(libTypes(c)).toEqual([]);
    expect([...c.props(c.getType('presentation', 'Button')!).keys()]).toEqual(expect.arrayContaining(['Content', 'FromRuntime']));
    expect(Object.keys(button.props!), 'the base objects are never mutated').toEqual(['Content']);
    c.setLayer('reflect:wpf', undefined);
    expect([...c.props(c.getType('presentation', 'Button')!).keys()]).toEqual(['Content']);
  });

  it('an untrusted workspace gets no project data', async () => {
    const c = base();
    await loadReflectedCatalogs(c, '/ws/a');
    await settle();
    env.trusted = false;
    const dumps = env.dumps;
    await loadReflectedCatalogs(c, '/ws/b');
    expect(libTypes(c)).toEqual([]);
    expect(env.dumps).toBe(dumps);
  });

  it('a slow dump of the previous workspace is discarded', async () => {
    const c = base();
    let open!: () => void;
    env.gate = new Promise((r) => (open = r));
    const a = loadReflectedCatalogs(c, '/ws/a');
    await settle();
    await loadReflectedCatalogs(c, '/ws/b');
    open();
    await a;
    expect(libTypes(c)).toEqual(['FromB']);
  });

  it('files added after the reflected layer survive a replacement', () => {
    const c = base();
    c.setLayer('reflect:project', { types: [{ name: 'Old', ns: URI, kind: 'control' }] });
    c.add({ types: [{ name: 'User', ns: URI, kind: 'control' }] });
    c.setLayer('reflect:project', { types: [{ name: 'New', ns: URI, kind: 'control' }] });
    expect(libTypes(c)).toEqual(['New', 'User']);
  });
});

describe('one CLR namespace in two assemblies', () => {
  const file: CatalogFile = {
    types: [
      { name: 'Left', ns: 'clr-namespace:Shared.Ui;assembly=One', kind: 'control', props: { Side: { type: 'string', attached: true } } },
      { name: 'Right', ns: 'clr-namespace:Shared.Ui;assembly=Two', kind: 'control' },
    ],
  };
  const make = (): Catalog => {
    const c = base();
    c.add(file);
    return c;
  };
  const names = (c: Catalog, uri: string): string[] => c.typesIn(c.nsIdForUri(uri)!).map((t) => t.name);

  it('without an assembly both are visible', () => {
    const c = make();
    const id = c.nsIdForUri('clr-namespace:Shared.Ui')!;
    expect(names(c, 'clr-namespace:Shared.Ui')).toEqual(['Left', 'Right']);
    expect(c.getType(id, 'Left')?.name).toBe('Left');
    expect(c.getType(id, 'Right')?.name).toBe('Right');
  });
  it('with an assembly only that one', () => {
    const c = make();
    expect(names(c, 'clr-namespace:Shared.Ui;assembly=One')).toEqual(['Left']);
    expect(names(c, 'clr-namespace:Shared.Ui;assembly=two')).toEqual(['Right']);
  });
  it('element completion lists both', () => {
    const s = makeService();
    s.catalog.add(file);
    const { text, offset } = withCaret('<Grid xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:u="clr-namespace:Shared.Ui"><u:|</Grid>');
    const got = s.complete(s.parse(text, 1, 'file:///v.xaml'), offset).map((e) => e.label);
    expect(got).toEqual(expect.arrayContaining(['u:Left', 'u:Right']));
  });
});
