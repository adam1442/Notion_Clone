import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory platform: path -> mtime. Directories are implied by the file paths.
const files = new Map<string, number>();
const run = vi.fn(async (_o: unknown) => ({ code: 1, stdout: '', stderr: '' }));

vi.mock('@/app/services', () => ({
  platform: () => ({
    fs: {
      stat: async (p: string) => (files.has(p) ? { mtimeMs: files.get(p)! } : null),
      readDir: async (dir: string) => {
        const out = new Map<string, { name: string; path: string; kind: 'dir' | 'file'; mtimeMs: number }>();
        for (const [p, m] of files) {
          if (!p.startsWith(`${dir}/`)) continue;
          const [name, ...rest] = p.slice(dir.length + 1).split('/');
          out.set(name!, { name: name!, path: `${dir}/${name}`, kind: rest.length ? 'dir' : 'file', mtimeMs: m });
        }
        if (!out.size) throw new Error('ENOENT');
        return [...out.values()];
      },
    },
    process: { run },
  }),
  platformReady: new Promise(() => undefined),
}));

const { clearOutputCache, findOutputAssembly } = await import('./requestBuilder');
const find = () => findOutputAssembly('/p', 'App', '/p/App.csproj');

beforeEach(() => {
  files.clear();
  run.mockClear();
  clearOutputCache();
});

describe('findOutputAssembly', () => {
  it('chooses the managed dll even when the native apphost exe is newer', async () => {
    files.set('/p/bin/Debug/net11.0-windows/App.dll', 100);
    files.set('/p/bin/Debug/net11.0-windows/App.exe', 200);
    expect(await find()).toBe('/p/bin/Debug/net11.0-windows/App.dll');
  });

  it('uses the exe when there is no dll (.NET Framework)', async () => {
    files.set('/p/bin/Debug/net48/App.exe', 100);
    expect(await find()).toBe('/p/bin/Debug/net48/App.exe');
  });

  it('keeps the newest build across Debug/Release and target frameworks', async () => {
    files.set('/p/bin/Debug/net8.0-windows/App.dll', 100);
    files.set('/p/bin/Debug/net9.0-windows/App.dll', 200);
    files.set('/p/bin/Release/net9.0-windows/App.dll', 300);
    files.set('/p/bin/Release/net9.0-windows/App.exe', 400);
    expect(await find()).toBe('/p/bin/Release/net9.0-windows/App.dll');
  });

  it('looks into a RuntimeIdentifier sub-folder', async () => {
    files.set('/p/bin/Debug/net9.0-windows/win-x64/App.dll', 100);
    files.set('/p/bin/Debug/net9.0-windows/win-x64/App.exe', 200);
    expect(await find()).toBe('/p/bin/Debug/net9.0-windows/win-x64/App.dll');
  });

  it('ignores reference assemblies in other sub-folders', async () => {
    files.set('/p/bin/Debug/net5.0-windows/App.dll', 100);
    files.set('/p/bin/Debug/net5.0-windows/ref/App.dll', 200);
    expect(await find()).toBe('/p/bin/Debug/net5.0-windows/App.dll');
  });

  it('falls back to msbuild TargetPath', async () => {
    files.set('/out/App.dll', 1);
    run.mockResolvedValueOnce({ code: 0, stdout: '/out/App.dll\n', stderr: '' });
    expect(await find()).toBe('/out/App.dll');
  });
});

describe('findOutputAssembly msbuild cache', () => {
  it('asks once, also for "not found", until a build finishes or the csproj changes', async () => {
    files.set('/p/App.csproj', 1);
    expect(await find()).toBeNull();
    expect(await find()).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
    files.set('/p/App.csproj', 2);
    await find();
    expect(run).toHaveBeenCalledTimes(2);
    clearOutputCache();
    await find();
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('asks again when a cached output was deleted', async () => {
    files.set('/out/App.dll', 1);
    run.mockResolvedValueOnce({ code: 0, stdout: '/out/App.dll\n', stderr: '' });
    expect(await find()).toBe('/out/App.dll');
    expect(await find()).toBe('/out/App.dll');
    expect(run).toHaveBeenCalledTimes(1);
    files.delete('/out/App.dll');
    expect(await find()).toBeNull();
    expect(run).toHaveBeenCalledTimes(2);
  });
});
