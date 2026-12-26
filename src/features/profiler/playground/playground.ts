/** Writes the Profiler Playground sample (templates/profiler-playground) into a new folder. Loaded only on demand. */
const FILES = import.meta.glob('../../../../templates/profiler-playground/**/*.{cs,xaml,csproj,slnx,md}', { query: '?raw', import: 'default' }) as Record<string, () => Promise<string>>;
const BASE = '../../../../templates/profiler-playground/';
export const PLAYGROUND_NAME = 'ProfilerPlayground';
export type PlaygroundFramework = 'net8.0' | 'net10.0';

export interface PlaygroundFs {
  stat(path: string): Promise<unknown>;
  mkdir(path: string, recursive?: boolean): Promise<unknown>;
  writeBytes(path: string, bytes: Uint8Array): Promise<unknown>;
}

export const frameworkFor = (installedTfms: readonly string[]): PlaygroundFramework =>
  installedTfms.some((t) => /^net(1\d)\./.test(t)) ? 'net10.0' : 'net8.0';

export async function playgroundFiles(framework: PlaygroundFramework): Promise<{ path: string; text: string }[]> {
  const out = await Promise.all(Object.entries(FILES).map(async ([key, load]) => {
    const path = key.slice(BASE.length);
    const text = await load();
    return { path, text: path.endsWith('.csproj') ? text.replace('net8.0-windows', `${framework}-windows`) : text };
  }));
  out.push({ path: '.gitignore', text: 'bin/\nobj/\n*.user\n' });
  return out;
}

/** Never overwrites: an existing folder is an error (`E_EXISTS`). Returns the solution to open. */
export async function createPlayground(parent: string, framework: PlaygroundFramework, fs: PlaygroundFs): Promise<{ dir: string; solution: string }> {
  const dir = `${parent.replace(/\\/g, '/').replace(/\/+$/, '')}/${PLAYGROUND_NAME}`;
  if (await fs.stat(dir)) throw Object.assign(new Error('exists'), { code: 'E_EXISTS' });
  await fs.mkdir(`${dir}/Scenarios`, true);
  for (const f of await playgroundFiles(framework)) await fs.writeBytes(`${dir}/${f.path}`, new TextEncoder().encode(f.text));
  return { dir, solution: `${dir}/${PLAYGROUND_NAME}.slnx` };
}
