import { describe, expect, it, vi } from 'vitest';
import { fileKey, normalizePath } from '@/features/profiler/ide/pathKey';
import { SourceResolver, buildIndex, generatedSources, isGeneratedPath, lineOfMember, listSourceFiles, matchPath, memberToken, shortTypeName, stripSourceLink } from '@/features/profiler/ide/sourceMap';

describe('normalizePath / fileKey', () => {
  it('turns backslashes into slashes and upper-cases the drive letter', () => expect(normalizePath('c:\\Proj\\A.cs')).toBe('C:/Proj/A.cs'));
  it('removes the long-path prefix', () => expect(normalizePath('\\\\?\\C:\\Proj\\A.cs')).toBe('C:/Proj/A.cs'));
  it('keeps UNC paths as UNC', () => expect(normalizePath('\\\\?\\UNC\\srv\\share\\A.cs')).toBe('//srv/share/A.cs'));
  it('collapses duplicate slashes and ./ segments', () => expect(normalizePath('C:\\a\\\\b/./c.cs')).toBe('C:/a/b/c.cs'));
  it('resolves .. segments', () => expect(normalizePath('C:/a/b/../c.cs')).toBe('C:/a/c.cs'));
  it('NFC-normalises (decomposed accents become one code point)', () => expect(normalizePath('C:/caf\u0065\u0301/A.cs')).toBe('C:/caf\u00e9/A.cs'));
  it('handles Persian folder and file names', () => expect(fileKey('C:\\پروژه\\نمایش.cs')).toBe('c:/پروژه/نمایش.cs'));
  it('file keys ignore case and slash style', () => expect(fileKey('c:\\PROJ\\a.CS')).toBe(fileKey('C:/proj/A.cs')));
  it('handles paths longer than 260 characters', () => { const p = `C:\\${'verylongfolder\\'.repeat(25)}A.cs`; expect(p.length).toBeGreaterThan(260); expect(normalizePath(p).startsWith('C:/verylongfolder/')).toBe(true); expect(normalizePath(p).endsWith('/A.cs')).toBe(true); });
});

const FILES = ['D:/work/App/src/Worker.cs', 'D:/work/App/src/MainWindow.xaml', 'D:/work/App/src/MainWindow.xaml.cs', 'D:/work/App/src/Util/Helpers.cs', 'D:/work/App/tests/Helpers.cs', 'D:/work/App/src/Views/Settings/نمایش.cs'];
const idx = buildIndex(FILES);

describe('matchPath', () => {
  it('exact match ignores drive case and slash style', () => expect(matchPath('d:\\WORK\\app\\src\\worker.cs', idx)).toMatchObject({ path: 'D:/work/App/src/Worker.cs', how: 'exact' }));
  it('moved to another drive: longest common suffix', () => expect(matchPath('C:\\build\\agent\\App\\src\\Worker.cs', idx)).toMatchObject({ path: 'D:/work/App/src/Worker.cs', how: 'suffix' }));
  it('prefers the candidate with the longest common tail', () => expect(matchPath('C:/x/App/src/Util/Helpers.cs', idx)).toMatchObject({ path: 'D:/work/App/src/Util/Helpers.cs' }));
  it('same file name in two folders is flagged ambiguous (shallowest wins)', () => { const r = matchPath('C:/elsewhere/Helpers.cs', idx)!; expect(r.ambiguous).toBe(true); expect(r.how).toBe('basename'); expect(r.path).toBe('D:/work/App/tests/Helpers.cs'); });
  it('a unique file name is a basename match, not ambiguous', () => expect(matchPath('Z:/q/Worker.cs', idx)).toMatchObject({ how: 'basename', ambiguous: false }));
  it('generated *.g.cs maps to the code-behind', () => expect(matchPath('D:/work/App/obj/Debug/net8.0-windows/MainWindow.g.cs', idx)).toMatchObject({ path: 'D:/work/App/src/MainWindow.xaml.cs', how: 'generated' }));
  it('generated *.g.i.cs maps to the same files', () => expect(matchPath('D:/work/App/obj/Debug/net8.0-windows/MainWindow.g.i.cs', idx)?.how).toBe('generated'));
  it('a generated file without a user-editable counterpart is never guessed', () => expect(matchPath('D:/work/App/obj/Debug/net8.0/App.AssemblyInfo.cs', idx)).toBeNull());
  it('deterministic-build path /_/src/Worker.cs', () => expect(matchPath('/_/src/Worker.cs', idx)).toMatchObject({ path: 'D:/work/App/src/Worker.cs', how: 'sourcelink' }));
  it('SourceLink raw.githubusercontent URL', () => expect(matchPath('https://raw.githubusercontent.com/acme/App/abc123/src/Util/Helpers.cs', idx)).toMatchObject({ path: 'D:/work/App/src/Util/Helpers.cs' }));
  it('unknown file is null', () => expect(matchPath('C:/nope/Missing.cs', idx)).toBeNull());
  it('Persian file name', () => expect(matchPath('c:\\old\\Views\\Settings\\نمایش.cs', idx)).toMatchObject({ path: 'D:/work/App/src/Views/Settings/نمایش.cs' }));
});

describe('helpers', () => {
  it('isGeneratedPath', () => { expect(isGeneratedPath('C:/a/obj/x.cs')).toBe(true); expect(isGeneratedPath('C:/a/Win.g.cs')).toBe(true); expect(isGeneratedPath('C:/a/Win.cs')).toBe(false); });
  it('generatedSources', () => expect(generatedSources('x/Main.g.cs')[0]).toBe('Main.xaml.cs'));
  it('stripSourceLink', () => { expect(stripSourceLink('/_/src/A.cs')).toBe('src/A.cs'); expect(stripSourceLink('C:/proj/A.cs')).toBeNull(); });
  it('shortTypeName handles generics and nesting', () => { expect(shortTypeName('MyApp.Reports.Builder`1')).toBe('Builder'); expect(shortTypeName('MyApp.Outer+Inner')).toBe('Inner'); expect(shortTypeName('List<int>')).toBe('List'); });
  it('memberToken cleans compiler names', () => {
    expect(memberToken('Load (async)')).toBe('Load'); expect(memberToken('get_Name')).toBe('Name'); expect(memberToken('.ctor', 'App.Worker')).toBe('Worker');
    expect(memberToken('Run › Step (local function)')).toBe('Step'); expect(memberToken('Worker.Crunch')).toBe('Crunch');
  });
  it('lineOfMember finds the declaration, not the calls', () => {
    const text = 'class W {\n  void A() {\n    Crunch(1);\n    this.Crunch(2);\n  }\n  public static int Crunch(int n)\n  {\n  }\n}';
    expect(lineOfMember(text, 'Crunch')).toBe(6);
  });
});

const deps = (over: Partial<ConstructorParameters<typeof SourceResolver>[0]> = {}) => ({
  listFiles: vi.fn(async () => FILES), exists: vi.fn(async () => false), ...over,
});

describe('SourceResolver', () => {
  it('lists the workspace once and caches answers', async () => {
    const d = deps(); const r = new SourceResolver(d);
    expect((await r.resolve({ file: 'c:\\x\\Worker.cs', line: 15 }))?.line).toBe(15);
    await r.resolve({ file: 'c:\\x\\Worker.cs', line: 15 });
    await r.resolve({ file: 'c:\\x\\Util\\Helpers.cs', line: 3 });
    expect(d.listFiles).toHaveBeenCalledTimes(1);
  });
  it('uses a file that exists on disk as reported (outside the index)', async () => {
    const r = new SourceResolver(deps({ exists: async (p) => p === 'E:/lib/Other.cs' }));
    expect(await r.resolve({ file: 'E:\\lib\\Other.cs', line: 2 })).toMatchObject({ path: 'E:/lib/Other.cs', how: 'disk' });
  });
  it('does not return a line for generated files (they are not the user source)', async () => {
    const r = new SourceResolver(deps());
    expect((await r.resolve({ file: 'D:/work/App/obj/Debug/MainWindow.g.cs', line: 77 }))?.line).toBeNull();
  });
  it('finds a type without a PDB path and the member line', async () => {
    const text = 'namespace App { class Worker {\n  public void Crunch()\n  {}\n} }';
    const r = new SourceResolver(deps({ readText: async () => text }));
    expect(await r.resolve({ type: 'App.Worker', member: 'Crunch' })).toMatchObject({ path: 'D:/work/App/src/Worker.cs', line: 2, how: 'type' });
  });
  it('skips a same-named file that does not declare the type', async () => {
    const r = new SourceResolver(deps({ readText: async () => 'class Other {}', workspaceSymbols: async () => [{ path: 'D:/work/App/src/Worker.cs', line: 9, name: 'Worker' }] }));
    expect(await r.resolve({ type: 'App.Worker' })).toMatchObject({ how: 'lsp', line: 9 });
  });
  it('falls back to a text search over the indexed files', async () => {
    const r = new SourceResolver(deps({ readText: async (p) => (p.endsWith('Helpers.cs') && p.includes('/src/') ? 'public class Zeta {\n}' : 'x') }));
    expect(await r.resolve({ type: 'Zeta' })).toMatchObject({ path: 'D:/work/App/src/Util/Helpers.cs', how: 'text', line: 1 });
  });
  it('caches negative answers too, clear() resets', async () => {
    const d = deps(); const r = new SourceResolver(d);
    expect(await r.resolve({ file: 'C:/none/Missing.cs' })).toBeNull();
    expect(await r.resolve({ file: 'C:/none/Missing.cs' })).toBeNull();
    expect(d.listFiles).toHaveBeenCalledTimes(1);
    r.clear(); await r.resolve({ file: 'C:/none/Missing.cs' });
    expect(d.listFiles).toHaveBeenCalledTimes(2);
  });
  it('returns null when nothing is known', async () => expect(await new SourceResolver(deps()).resolve({})).toBeNull());
});

describe('listSourceFiles', () => {
  it('skips bin/obj/.git/node_modules and non-source files', async () => {
    const tree: Record<string, { name: string; path: string; kind: string }[]> = {
      '/r': [{ name: 'src', path: '/r/src', kind: 'dir' }, { name: 'bin', path: '/r/bin', kind: 'dir' }, { name: 'obj', path: '/r/obj', kind: 'dir' }, { name: 'a.cs', path: '/r/a.cs', kind: 'file' }, { name: 'x.png', path: '/r/x.png', kind: 'file' }],
      '/r/src': [{ name: 'b.xaml', path: '/r/src/b.xaml', kind: 'file' }],
      '/r/bin': [{ name: 'z.cs', path: '/r/bin/z.cs', kind: 'file' }],
    };
    expect((await listSourceFiles('/r', async (p) => tree[p] ?? [])).sort()).toEqual(['/r/a.cs', '/r/src/b.xaml']);
  });
  it('stops at the limit', async () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ name: `f${i}.cs`, path: `/r/f${i}.cs`, kind: 'file' }));
    expect((await listSourceFiles('/r', async () => many, 10)).length).toBeGreaterThanOrEqual(10);
  });
});
