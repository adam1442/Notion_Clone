import type { PluginManifest, PluginRecord } from '@/plugins';

export function makeManifest(patch: Partial<PluginManifest> = {}): PluginManifest {
  return {
    schema: 1,
    id: 'acme.hello',
    name: 'hello',
    displayName: 'Hello World',
    version: '1.0.0',
    publisher: 'acme',
    description: 'Says hello',
    kind: 'declarative',
    engines: { kekenik: '*', api: 1 },
    icon: 'icon.png',
    readme: 'README.md',
    categories: ['Productivity'],
    keywords: [],
    activationEvents: [],
    contributes: {},
    permissions: [],
    extensionDependencies: {},
    recommendations: { fileExtensions: [], fileNames: [] },
    preview: false,
    capabilities: { untrustedWorkspaces: 'supported' },
    needsReload: false,
    core: false,
    ...patch,
  };
}

export function makeRecord(patch: Partial<Omit<PluginRecord, 'manifest'>> & { manifest?: Partial<PluginManifest> } = {}): PluginRecord {
  const { manifest: manifestPatch, ...rest } = patch;
  const manifest = makeManifest(manifestPatch);
  return {
    id: manifest.id,
    manifest,
    kind: manifest.kind,
    status: 'active',
    enabled: true,
    source: manifest.kind === 'builtin' ? 'builtin' : 'file',
    version: manifest.version,
    pinned: false,
    requiresReload: false,
    dependents: [],
    recentFailures: 0,
    ...rest,
  };
}
