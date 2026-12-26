import { basename, dirname, join } from '@/platform/path';
import { ProfilerError } from '../host/client';

/** What the user chose to profile. */
export type ProfileTarget =
  | { kind: 'project'; projectPath: string; name: string; framework?: string }
  | { kind: 'process'; pid: number; label: string };

export const targetTitle = (t: ProfileTarget): string => (t.kind === 'project' ? t.name : t.label);
export const targetKey = (t: ProfileTarget): string => (t.kind === 'project' ? `project:${t.projectPath}` : `pid:${t.pid}`);

/** First 16 hex characters of SHA-256 over the lower-cased, forward-slash root (ARCHITECTURE.md ▸ session store). */
export async function workspaceKeyOf(root: string): Promise<string> {
  const text = root.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

const netVersion = (tfm: string): number => {
  const m = /^net(\d+)\.(\d+)/i.exec(tfm);
  return m ? Number(m[1]) * 100 + Number(m[2]) : -1;
};

/** The framework to build/run: the requested one if the project has it, else the newest `net6.0+` one. */
export function pickFramework(frameworks: readonly string[], preferred?: string): string {
  if (preferred && frameworks.some((f) => f.toLowerCase() === preferred.toLowerCase())) return preferred;
  const modern = frameworks.filter((f) => netVersion(f) >= 600).sort((a, b) => netVersion(b) - netVersion(a));
  if (modern[0]) return modern[0];
  throw new ProfilerError('E_UNSUPPORTED_RUNTIME', 'This project does not target .NET 6 or newer.');
}

/** `<project>/bin/<configuration>/<tfm>/<assembly>.dll` (default MSBuild layout). */
export const outputDllPath = (projectPath: string, assemblyName: string, configuration: string, tfm: string): string =>
  join(dirname(projectPath), 'bin', configuration, tfm, `${assemblyName}.dll`);

/** Assemblies that count as "my code": the project and the projects it references. */
export function userAssemblies(assemblyName: string, projectRefs: readonly string[], projectPath: string, assemblyOf: (path: string) => string | undefined): string[] {
  const out = new Set<string>([assemblyName]);
  for (const r of projectRefs) {
    const abs = join(dirname(projectPath), r.replace(/\\/g, '/'));
    out.add(assemblyOf(abs) ?? basename(abs, '.csproj'));
  }
  return [...out];
}

export interface ProfileContext { name: string; configuration: string; framework: string; userModules: string[]; outputDirs: string[] }
