import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetDynamicLanguagesForTests } from '@/features/editor/languages/languageRegistry';
import { MemoryFs } from '@/platform/web/memoryFs';
import { PluginHost, resetPluginHostForTests } from '../host/pluginHost';
import { PackageError, readKPlugin, sha256Hex } from '../packaging/kplugin';
import { parseRegistryPlugin, type RegistryPlugin } from '../catalog/registry';
import { constantTimeEqualHex, hexToBytes, INSTALL_STAGES, InstallError, runInstall, type ConsentRequest, type InstallDeps, type InstallProgress, type InstallStage } from '../install/pipeline';
import { verifyEd25519Signature } from '../install/signature';
import { baseManifest, buildPackage, FakeEnv } from './helpers';
import { buildRelease, rawEntry } from './catalogFixtures';

const STAGING = '/data/cache/updates';
let hosts: PluginHost[] = [];

afterEach(() => {
  hosts.forEach((h) => h.dispose());
  hosts = [];
  resetPluginHostForTests();
  resetDynamicLanguagesForTests();
  vi.useRealTimers();
});

async function bootHost(env = new FakeEnv()): Promise<{ env: FakeEnv; host: PluginHost }> {
  const host = new PluginHost(env);
  hosts.push(host);
  await host.start();
  return { env, host };
}

interface Rig {
  env: FakeEnv;
  host: PluginHost;
  deps: InstallDeps;
  plugin: RegistryPlugin;
  downloads: string[];
  confirmations: ConsentRequest[];
  staging: MemoryFs;
}

/** `served` = what the fake server returns for the package URL. */
async function rig(served: Uint8Array, entryRaw: Record<string, unknown>, over: Partial<InstallDeps> = {}, existing?: { env: FakeEnv; host: PluginHost }): Promise<Rig> {
  const { env, host } = existing ?? (await bootHost());
  const plugin = parseRegistryPlugin(entryRaw).plugin!;
  const downloads: string[] = [];
  const confirmations: ConsentRequest[] = [];
  const staging = env.fs;
  const deps: InstallDeps = {
    appVersion: '0.0.20',
    stagingDir: STAGING,
    host,
    download: async (o) => {
      downloads.push(o.url);
      if (o.signal?.aborted) throw new Error('aborted');
      await staging.writeBytes(o.dest, served);
      o.onProgress({ received: served.length / 2, total: served.length });
      o.onProgress({ received: served.length, total: served.length });
      return { size: served.length };
    },
    readFile: (p) => staging.readBytes(p),
    removeFile: (p) => staging.remove(p),
    mkdir: (p) => staging.mkdir(p, true),
    inspect: async (bytes) => {
      try {
        const c = await readKPlugin(bytes);
        return { manifest: c.manifest, sha256: c.sha256 };
      } catch (e) {
        if (e instanceof PackageError) throw new Error(e.message);
        throw e;
      }
    },
    sha256: sha256Hex,
    confirm: async (req) => {
      confirmations.push(req);
      return { consent: [...req.version.permissions] };
    },
    ...over,
  };
  return { env, host, deps, plugin, downloads, confirmations, staging };
}

const noProgress = (): void => undefined;
const stagedFiles = async (r: Rig): Promise<string[]> => ((await r.staging.stat(STAGING)) ? (await r.staging.readDir(STAGING)).map((e) => e.name) : []);

describe('happy path', () => {
  it('installs a declarative plugin through every stage with monotonic progress', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw);
    const events: InstallProgress[] = [];
    const outcome = await runInstall({ plugin: r.plugin }, r.deps, (p) => events.push(p));
    expect(outcome).toMatchObject({ id: 'acme.demo', version: '1.0.0', signature: 'none' });
    expect(r.host.get('acme.demo')).toMatchObject({ version: '1.0.0', source: 'registry', enabled: true });
    const stages = events.map((e) => e.stage).filter((s, i, a) => a.indexOf(s) === i);
    expect(stages).toEqual([...INSTALL_STAGES]);
    const fractions = events.map((e) => e.fraction);
    expect([...fractions].sort((a, b) => a - b)).toEqual(fractions);
    expect(fractions.at(-1)).toBe(1);
    expect(await stagedFiles(r)).toEqual([]); // staging file removed
  });

  it('stages under plugin-<id>-<version>.zip inside the updates cache', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw);
    let dest = '';
    r.deps.download = async (o) => {
      dest = o.dest;
      await r.staging.writeBytes(o.dest, rel.bytes);
      return { size: rel.bytes.length };
    };
    await runInstall({ plugin: r.plugin }, r.deps, noProgress);
    expect(dest).toBe(`${STAGING}/plugin-acme.demo-1.0.0.zip`);
  });

  it('caps the download at the announced size plus a small tolerance, never above 5 MiB', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw);
    let cap = 0;
    const inner = r.deps.download;
    r.deps.download = (o) => {
      cap = o.maxBytes;
      return inner(o);
    };
    await runInstall({ plugin: r.plugin }, r.deps, noProgress);
    expect(cap).toBe(rel.bytes.length + 1024);
  });
});

describe('verification failures leave nothing behind', () => {
  it('wrong hash → hash-mismatch, staged file deleted, nothing installed', async () => {
    const rel = await buildRelease({}, { sha256: 'f'.repeat(64) });
    const r = await rig(rel.bytes, rel.raw);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'hash-mismatch', stage: 'verify' });
    expect(r.host.get('acme.demo')).toBeUndefined();
    expect(await stagedFiles(r)).toEqual([]);
    expect(r.confirmations).toHaveLength(0);
  });

  it('tampered bytes (one flipped bit) → hash-mismatch', async () => {
    const rel = await buildRelease();
    const bad = rel.bytes.slice();
    bad[bad.length >> 1]! ^= 1;
    const r = await rig(bad, rel.raw);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'hash-mismatch' });
  });

  it('size announced by the registry does not match → size-mismatch', async () => {
    const rel = await buildRelease({}, { size: 99_999 });
    const r = await rig(rel.bytes, rel.raw);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'size-mismatch' });
  });

  it('a download that ignores the cap is rejected (too-large)', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw);
    r.deps.download = async (o) => {
      await r.staging.writeBytes(o.dest, rel.bytes);
      return { size: rel.bytes.length + 5000 };
    };
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'too-large' });
    expect(await stagedFiles(r)).toEqual([]);
  });

  it('truncated zip with a matching hash → invalid-package (hardened reader)', async () => {
    const rel = await buildRelease();
    const truncated = rel.bytes.slice(0, Math.floor(rel.bytes.length / 2));
    const entry = rawEntry({}, { sha256: await sha256Hex(truncated), size: truncated.length });
    const r = await rig(truncated, entry);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'invalid-package', stage: 'unpack' });
    expect(r.host.get('acme.demo')).toBeUndefined();
  });

  it('HTML error page served as the package → hash-mismatch', async () => {
    const rel = await buildRelease();
    const html = new TextEncoder().encode('<html>404 Not Found</html>'.padEnd(rel.bytes.length, ' '));
    const r = await rig(html, rel.raw);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'hash-mismatch' });
  });

  it('zip-slip: a package with ../ entries is rejected even when the registry hash matches', async () => {
    const { writeKPlugin } = await import('../packaging/kplugin');
    const evil = writeKPlugin({ 'plugin.json': JSON.stringify(baseManifest()), 'icon.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>', 'README.md': '# x', '../evil.txt': 'x' });
    const entry = rawEntry({}, { sha256: await sha256Hex(evil), size: evil.length });
    const r = await rig(evil, entry);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'invalid-package' });
    expect(r.host.get('acme.demo')).toBeUndefined();
  });

  it.each([
    ['id', { id: 'evil.other' }],
    ['version', { version: '9.9.9' }],
    ['kind', { kind: 'code', main: 'main.js', permissions: [] }],
  ])('manifest %s differing from the registry is rejected', async (_n, manifestOver) => {
    const real = buildPackage(baseManifest({ id: 'acme.demo', version: '1.0.0', ...manifestOver }), { 'main.js': 'exports.activate=()=>{}' });
    const entry = rawEntry({}, { sha256: await sha256Hex(real), size: real.length });
    const r = await rig(real, entry);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'manifest-mismatch' });
    expect(r.confirmations).toHaveLength(0);
  });

  it('a package that asks for MORE permissions than the registry listed is rejected', async () => {
    const greedy = buildPackage(baseManifest({ kind: 'code', main: 'main.js', permissions: ['workspace.read', 'workspace.write'], activationEvents: ['onStartup'] }), { 'main.js': 'x' });
    const entry = rawEntry({}, { kind: 'code', permissions: ['workspace.read'], sha256: await sha256Hex(greedy), size: greedy.length });
    const r = await rig(greedy, entry);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'manifest-mismatch' });
  });
});

describe('policy', () => {
  it('refuses insecure package URLs before downloading', async () => {
    const rel = await buildRelease();
    const entry = parseRegistryPlugin(rel.raw).plugin!;
    entry.versions[0]!.url = 'http://evil.test/a.kplugin';
    const r = await rig(rel.bytes, rel.raw);
    await expect(runInstall({ plugin: entry }, r.deps, noProgress)).rejects.toMatchObject({ code: 'insecure-url' });
    expect(r.downloads).toHaveLength(0);
  });

  it('explains an incompatible app version without downloading', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw);
    r.deps.appVersion = '3.0.0';
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'incompatible', message: expect.stringContaining('needs Kekenik Code') });
    expect(r.downloads).toHaveLength(0);
  });

  it('declining the consent dialog installs nothing and cleans up', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw, { confirm: async () => null });
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'declined' });
    expect(r.host.get('acme.demo')).toBeUndefined();
    expect(await stagedFiles(r)).toEqual([]);
  });

  it('code plugins stay blocked without the global switch (host policy), and leave no partial install', async () => {
    const manifest = baseManifest({ kind: 'code', main: 'main.js', permissions: ['workspace.read'], activationEvents: ['onStartup'] });
    const bytes = buildPackage(manifest, { 'main.js': 'x' });
    const entry = rawEntry({}, { kind: 'code', permissions: ['workspace.read'], sha256: await sha256Hex(bytes), size: bytes.length });
    const r = await rig(bytes, entry);
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'commit-failed', message: expect.stringMatching(/Code plugins are turned off/) });
    expect(r.host.get('acme.demo')).toBeUndefined();
  });

  it('consent request reports the package as read from disk and the added permissions', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw);
    await runInstall({ plugin: r.plugin }, r.deps, noProgress);
    expect(r.confirmations[0]!.addedPermissions).toEqual([]);
    expect(r.confirmations[0]!.existing).toBeUndefined();
    expect((r.confirmations[0]!.pkg as { manifest: { id: string } }).manifest.id).toBe('acme.demo');
  });
});

describe('cancellation', () => {
  it('aborting before start throws cancelled without side effects', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw);
    const ctl = new AbortController();
    ctl.abort();
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress, ctl.signal)).rejects.toMatchObject({ code: 'cancelled' });
    expect(r.downloads).toHaveLength(0);
  });

  it('aborting during the download cancels and removes the partial file', async () => {
    const rel = await buildRelease();
    const ctl = new AbortController();
    const r = await rig(rel.bytes, rel.raw);
    r.deps.download = async (o) => {
      await r.staging.writeBytes(o.dest, rel.bytes.slice(0, 10)); // partial
      ctl.abort();
      throw new Error('interrupted');
    };
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress, ctl.signal)).rejects.toMatchObject({ code: 'cancelled', stage: 'download' });
    expect(await stagedFiles(r)).toEqual([]);
    expect(r.host.get('acme.demo')).toBeUndefined();
  });

  it('an interrupted download (network drop) is a readable download-failed', async () => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw);
    r.deps.download = async () => {
      throw new Error('connection reset');
    };
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'download-failed', message: expect.stringContaining('connection reset') });
  });

  it('cancelling while the consent dialog is open (abort then decline) leaves nothing', async () => {
    const rel = await buildRelease();
    const ctl = new AbortController();
    const r = await rig(rel.bytes, rel.raw, {
      confirm: async () => {
        ctl.abort();
        return { consent: [] };
      },
    });
    // The user pressed install after aborting: the commit stage must notice the abort.
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress, ctl.signal)).rejects.toMatchObject({ code: 'cancelled', stage: 'commit' });
    expect(r.host.get('acme.demo')).toBeUndefined();
  });
});

describe('fault injection at every stage (+ startup repair)', () => {
  it.each(INSTALL_STAGES.map((s) => [s]))('a crash at "%s" never leaves a half-installed plugin', async (stage: InstallStage) => {
    const rel = await buildRelease();
    const r = await rig(rel.bytes, rel.raw, {
      fault: (s) => {
        if (s === stage) throw new Error(`injected fault at ${s}`);
      },
    });
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toBeInstanceOf(InstallError);
    expect(await stagedFiles(r)).toEqual([]);
    // "Restart": a fresh host over the same disk must come up consistent.
    r.host.dispose();
    const second = await bootHost(r.env);
    const record = second.host.get('acme.demo');
    if (stage === 'activate') {
      // The commit point (state.json) was reached: the plugin is fully installed and usable.
      expect(record).toMatchObject({ version: '1.0.0', status: 'active' });
    } else {
      expect(record).toBeUndefined();
    }
    const listing = await r.env.fs.readDir('C:/data/plugins/installed').catch(() => []);
    expect(listing.map((e) => e.name)).toEqual(stage === 'activate' ? ['acme.demo'] : []);
  });

  it('a crash while writing state.json (disk full) keeps the previous version', async () => {
    const v1 = await buildRelease();
    const first = await rig(v1.bytes, v1.raw);
    await runInstall({ plugin: first.plugin }, first.deps, noProgress);
    const v2 = await buildRelease({ version: '1.1.0' });
    const entry = rawEntry({ latest: '1.1.0' }, { version: '1.1.0', sha256: v2.sha256, size: v2.bytes.length });
    const failing = first.env.fs;
    const realWrite = failing.writeBytes.bind(failing);
    failing.writeBytes = async (p: string, d: Uint8Array) => {
      if (p.endsWith('state.json')) throw new Error('ENOSPC: no space left on device');
      return realWrite(p, d);
    };
    const r2 = await rig(v2.bytes, entry, {}, first);
    await expect(runInstall({ plugin: r2.plugin }, r2.deps, noProgress)).rejects.toMatchObject({ code: 'commit-failed' });
    failing.writeBytes = realWrite;
    first.host.dispose();
    const restarted = await bootHost(first.env);
    expect(restarted.host.get('acme.demo')).toMatchObject({ version: '1.0.0', status: 'active' });
    const versions = (await first.env.fs.readDir('C:/data/plugins/installed/acme.demo')).map((e) => e.name);
    expect(versions).toEqual(['1.0.0']);
  });
});

describe('updates through the pipeline', () => {
  async function installedV1(): Promise<Rig> {
    const v1 = await buildRelease();
    const r = await rig(v1.bytes, v1.raw);
    await runInstall({ plugin: r.plugin }, r.deps, noProgress);
    return r;
  }

  it('updates to a newer version, keeps the previous one and can roll back', async () => {
    const first = await installedV1();
    const v2 = await buildRelease({ version: '1.0.1' });
    const entry = rawEntry({ latest: '1.0.1' }, { version: '1.0.1', sha256: v2.sha256, size: v2.bytes.length });
    const r2 = await rig(v2.bytes, entry, {}, first);
    const outcome = await runInstall({ plugin: r2.plugin }, r2.deps, noProgress);
    expect(outcome).toMatchObject({ version: '1.0.1', previousVersion: '1.0.0' });
    expect(r2.confirmations[0]!.existing?.version).toBe('1.0.0');
    expect(first.host.get('acme.demo')).toMatchObject({ version: '1.0.1', previousVersion: '1.0.0' });
    await first.host.rollback('acme.demo');
    expect(first.host.get('acme.demo')?.version).toBe('1.0.0');
  });

  it('auto-rolls back when the new version fails to activate', async () => {
    const first = await installedV1();
    const v2 = await buildRelease({ version: '1.0.1' });
    const entry = rawEntry({ latest: '1.0.1' }, { version: '1.0.1', sha256: v2.sha256, size: v2.bytes.length });
    const r2 = await rig(v2.bytes, entry, {}, first);
    const realGet = r2.deps.host.get.bind(r2.deps.host);
    let calls = 0;
    r2.deps.host = {
      get: (id) => {
        const rec = realGet(id);
        calls++;
        // First call is the "existing" lookup; later ones simulate an activation error of the new version.
        return calls > 1 && rec ? { ...rec, status: 'error', lastError: 'boom' } : rec;
      },
      install: (b, o) => first.host.install(b, o),
      rollback: (id) => first.host.rollback(id),
    };
    await expect(runInstall({ plugin: r2.plugin }, r2.deps, noProgress)).rejects.toMatchObject({ code: 'activation-failed', message: expect.stringContaining('restored 1.0.0') });
    expect(first.host.get('acme.demo')?.version).toBe('1.0.0');
  });

  it('reports added permissions on update so the UI can ask again', async () => {
    const first = await installedV1();
    const perms = buildPackage(baseManifest({ version: '1.0.1', kind: 'code', main: 'main.js', permissions: ['workspace.read'], activationEvents: ['onStartup'] }), { 'main.js': 'x' });
    const entry = rawEntry({ latest: '1.0.1' }, { version: '1.0.1', kind: 'code', permissions: ['workspace.read'], sha256: await sha256Hex(perms), size: perms.length });
    const r2 = await rig(perms, entry, { confirm: async () => null }, first);
    const seen: ConsentRequest[] = [];
    r2.deps.confirm = async (req) => {
      seen.push(req);
      return null;
    };
    await expect(runInstall({ plugin: r2.plugin }, r2.deps, noProgress)).rejects.toMatchObject({ code: 'declined' });
    expect(seen[0]!.addedPermissions).toEqual(['workspace.read']);
    expect(first.host.get('acme.demo')?.version).toBe('1.0.0');
  });
});

describe('local registries', () => {
  it('copies the package from the registry folder (no download) and still verifies hash + manifest', async () => {
    const rel = await buildRelease({}, { url: 'pkgs/demo.kplugin' });
    const entry = rel.raw;
    const r = await rig(rel.bytes, entry);
    const plugin = parseRegistryPlugin(entry, { allowRelativeUrls: true }).plugin!;
    r.deps.readLocalPackage = async (p) => {
      expect(p).toBe('pkgs/demo.kplugin');
      return rel.bytes;
    };
    await runInstall({ plugin, isLocalRegistry: true }, r.deps, noProgress);
    expect(r.downloads).toHaveLength(0);
    expect(r.host.get('acme.demo')?.version).toBe('1.0.0');
  });

  it('a tampered local package is rejected', async () => {
    const rel = await buildRelease({}, { url: 'pkgs/demo.kplugin' });
    const r = await rig(rel.bytes, rel.raw);
    const plugin = parseRegistryPlugin(rel.raw, { allowRelativeUrls: true }).plugin!;
    const bad = rel.bytes.slice();
    bad[20]! ^= 0xff;
    r.deps.readLocalPackage = async () => bad;
    await expect(runInstall({ plugin, isLocalRegistry: true }, r.deps, noProgress)).rejects.toMatchObject({ code: 'hash-mismatch' });
  });
});

describe('signatures (reserved slot)', () => {
  async function signed() {
    const rel = await buildRelease();
    const keys = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, keys.privateKey, hexToBytes(rel.sha256) as BufferSource));
    const b64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
    return { rel, publicKey: b64(raw), signature: `ed25519:${b64(sig)}`, b64 };
  }

  it('verifies a valid Ed25519 signature', async () => {
    const s = await signed();
    const entry: Record<string, unknown> = { ...s.rel.raw, publisher: { name: 'Acme', id: 'acme', verified: true, publicKey: s.publicKey } };
    (entry.versions as Record<string, unknown>[])[0]!.signature = s.signature;
    const r = await rig(s.rel.bytes, entry, { verifySignature: verifyEd25519Signature });
    expect(await runInstall({ plugin: r.plugin }, r.deps, noProgress)).toMatchObject({ signature: 'verified' });
  });

  it('rejects a wrong signature', async () => {
    const s = await signed();
    const other = await signed();
    const entry: Record<string, unknown> = { ...s.rel.raw, publisher: { name: 'Acme', id: 'acme', verified: true, publicKey: s.publicKey } };
    (entry.versions as Record<string, unknown>[])[0]!.signature = other.signature;
    const r = await rig(s.rel.bytes, entry, { verifySignature: verifyEd25519Signature });
    await expect(runInstall({ plugin: r.plugin }, r.deps, noProgress)).rejects.toMatchObject({ code: 'bad-signature' });
  });

  it('is honest when verification is unsupported: “unverified”, never “verified”', async () => {
    const s = await signed();
    const entry: Record<string, unknown> = { ...s.rel.raw };
    (entry.versions as Record<string, unknown>[])[0]!.signature = s.signature; // no publisher key
    const r = await rig(s.rel.bytes, entry, { verifySignature: verifyEd25519Signature });
    expect(await runInstall({ plugin: r.plugin }, r.deps, noProgress)).toMatchObject({ signature: 'unverified' });
  });
});

describe('helpers', () => {
  it('constantTimeEqualHex', () => {
    expect(constantTimeEqualHex('abcd', 'abcd')).toBe(true);
    expect(constantTimeEqualHex('abcd', 'abce')).toBe(false);
    expect(constantTimeEqualHex('abcd', 'abc')).toBe(false);
  });
  it('hexToBytes', () => {
    expect(Array.from(hexToBytes('00ff10'))).toEqual([0, 255, 16]);
  });
});
