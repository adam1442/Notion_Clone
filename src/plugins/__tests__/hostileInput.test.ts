import { describe, expect, it } from 'vitest';
import { languageIdForPath } from '@/features/editor/languages/languageRegistry';
import { parseRegistryIndex } from '../catalog/registry';
import { svgProblems } from '../packaging/images';
import { DisposableStore } from '@/core/disposable';
import { createContext } from '../host/context';
import { PluginLog } from '../host/pluginLog';
import { validateManifest } from '../packaging/manifest';
import { PluginDataStore } from '../storage/pluginData';
import { baseManifest, FakeEnv } from './helpers';

describe('names that collide with Object.prototype', () => {
  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'])('%s is plain text', (name) => {
    expect(languageIdForPath(`C:/p/${name}`)).toBe('plaintext');
    expect(languageIdForPath(`C:/p/a.${name}`)).toBe('plaintext');
  });
});

describe('SVG validator evasions', () => {
  it.each([
    '<svg><x:script xmlns:x="http://www.w3.org/2000/svg">a</x:script></svg>',
    '<svg><rect style="fill:u&#114;l(http://e)"/></svg>',
    '<svg><rect style="fill:u\\72l(http://e)"/></svg>',
    '<svg><a href="&#106;avascript:alert(1)"/></svg>',
  ])('rejects %s', (svg) => expect(svgProblems(svg).length).toBeGreaterThan(0));
});

describe('hostile registry documents', () => {
  it.each(['', 'null', '[]', '1', '"x"', '{', '{"__proto__":{"schema":1},"plugins":[]}'])('%s never yields plugins or a TypeError', (text) => {
    try {
      expect(parseRegistryIndex(text).plugins).toEqual([]);
    } catch (e) {
      expect(e).not.toBeInstanceOf(TypeError);
    }
  });
  it('skips junk entries and does not pollute prototypes', () => {
    const index = parseRegistryIndex('{"schema":1,"plugins":[null,1,"x",[],{"id":"__proto__"},{"id":"a.b","__proto__":{"polluted":1}}]}');
    expect(index.plugins).toEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('plugin context boundaries', () => {
  const context = () => {
    const env = new FakeEnv();
    return createContext({
      manifest: validateManifest(baseManifest({ kind: 'code', main: 'm.js' })).manifest!, granted: new Set(['ui.statusBar', 'editor.commands']), env,
      storage: new PluginDataStore(env.fs, 'C:/d'), log: new PluginLog('acme.demo'), owned: new DisposableStore(), extensionPath: '',
    });
  };
  it('a status bar item cannot be bound to a foreign command', () => {
    const item = context().window.statusBar.createItem({ id: 'x' });
    expect(() => (item.command = 'file.deleteAll')).toThrow(/foreign command/);
    item.command = 'acme.demo.run';
    expect(item.command).toBe('acme.demo.run');
  });
  it('storage keys that exist on Object.prototype read as missing', async () => {
    const store = context().storage;
    for (const key of ['constructor', 'toString', '__proto__']) await expect(store.get(key)).resolves.toBeUndefined();
    await store.set('constructor', 1);
    await expect(store.get('constructor')).resolves.toBe(1);
  });
});
