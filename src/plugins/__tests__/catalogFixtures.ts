import { sha256Hex } from '../packaging/kplugin';
import type { RegistryPlugin, RegistryVersion } from '../catalog/registry';
import { baseManifest, buildPackage } from './helpers';

export const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

/** A raw (JSON-shaped) registry entry exactly as an author would submit it. */
export function rawEntry(over: Record<string, unknown> = {}, versionOver: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'acme.demo',
    displayName: 'Demo',
    publisher: { name: 'Acme', id: 'acme', verified: false },
    description: 'A demo plugin',
    categories: ['Languages'],
    keywords: ['demo', 'sample'],
    license: 'MIT',
    repository: 'https://github.com/acme/demo',
    latest: '1.0.0',
    versions: [
      {
        version: '1.0.0',
        engines: { kekenik: '^0.0.20', api: 1 },
        kind: 'declarative',
        permissions: [],
        url: 'https://github.com/acme/demo/releases/download/v1.0.0/acme.demo-1.0.0.kplugin',
        sha256: 'a'.repeat(64),
        size: 1234,
        publishedAt: '2026-01-01T00:00:00Z',
        ...versionOver,
      },
    ],
    ...over,
  };
}

export function indexText(plugins: unknown[], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ schema: 1, generatedAt: '2026-01-10T00:00:00Z', plugins, ...extra });
}

/** Generated corpus for the search benchmark: deterministic, mixed English/Persian. */
export function corpus(n: number): RegistryPlugin[] {
  const words = ['shader', 'glsl', 'yaml', 'toml', 'theme', 'solarized', 'linter', 'format', 'snippets', 'markdown', 'terminal', 'docker', 'kubernetes', 'rust', 'python', 'csharp', 'xaml', 'wpf', 'graph', 'debug', 'ثبت', 'رنگ', 'زبان', 'ویرایشگر'];
  const out: RegistryPlugin[] = [];
  for (let i = 0; i < n; i++) {
    const a = words[i % words.length]!;
    const b = words[(i * 7 + 3) % words.length]!;
    const c = words[(i * 13 + 5) % words.length]!;
    out.push({
      id: `pub${i % 97}.plugin-${i}`,
      displayName: `${a} ${b} tools ${i}`,
      publisher: { name: `Publisher ${i % 97}`, id: `pub${i % 97}`, verified: i % 11 === 0 },
      description: `Adds ${b} and ${c} support with ${a} highlighting for everyday projects number ${i}.`,
      categories: [['Languages', 'Themes', 'Linters', 'Snippets'][i % 4]!],
      keywords: [a, b, c],
      latest: '1.0.0',
      versions: [
        {
          version: '1.0.0',
          engines: { kekenik: '^0.0.20', api: 1 },
          kind: i % 5 === 0 ? 'code' : 'declarative',
          permissions: [],
          url: 'https://example.com/x.kplugin',
          sha256: 'b'.repeat(64),
          size: 100,
          publishedAt: 1_700_000_000_000 + i * 1000,
        },
      ],
      preview: false,
      recommendations: { fileExtensions: [], fileNames: [] },
    });
  }
  return out;
}

export interface BuiltRelease {
  bytes: Uint8Array;
  sha256: string;
  version: RegistryVersion;
  raw: Record<string, unknown>;
}

/** A real `.kplugin` plus the registry entry that describes it. */
export async function buildRelease(manifestOver: Record<string, unknown> = {}, versionOver: Record<string, unknown> = {}): Promise<BuiltRelease> {
  const manifest = baseManifest({ id: 'acme.demo', version: '1.0.0', ...manifestOver });
  const bytes = buildPackage(manifest);
  const sha256 = await sha256Hex(bytes);
  const raw = rawEntry(
    { id: manifest.id, displayName: String(manifest.displayName ?? 'Demo'), latest: manifest.version },
    { version: manifest.version, kind: manifest.kind, permissions: manifest.permissions ?? [], sha256, size: bytes.length, ...versionOver },
  );
  const version = (raw.versions as RegistryVersion[])[0]!;
  return { bytes, sha256, version, raw };
}
