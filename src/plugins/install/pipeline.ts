/**
 * Secure install pipeline for registry packages.
 *
 *   resolve → compatibility → download → verify → unpack(validate) → consent → commit → activate
 *
 * Invariants (each one has a failure-injection test in `src/plugins/__tests__/install.pipeline.test.ts`):
 *  - bytes reach the host ONLY after their SHA-256 equals the registry value and the manifest equals the registry entry;
 *  - every stage is cancellable and leaves NO partial state: the staged download is always deleted, and an update that
 *    fails to commit or to re-activate is rolled back to the previous version;
 *  - the pipeline never runs plugin code. Code plugins additionally need the global switch + explicit consent, which the
 *    host enforces again in `install()`.
 *
 * All side effects are injected (`InstallDeps`), so the pipeline runs identically in Node tests and in the app.
 */
import type { Permission } from '../api/types';
import { satisfies } from '../semver';
import { pickVersion, MAX_PACKAGE_BYTES, type RegistryPlugin, type RegistryVersion } from '../catalog/registry';

export type InstallStage = 'resolve' | 'compatibility' | 'download' | 'verify' | 'unpack' | 'consent' | 'commit' | 'activate';
export const INSTALL_STAGES: readonly InstallStage[] = ['resolve', 'compatibility', 'download', 'verify', 'unpack', 'consent', 'commit', 'activate'];

export type InstallErrorCode =
  | 'incompatible'
  | 'insecure-url'
  | 'download-failed'
  | 'too-large'
  | 'size-mismatch'
  | 'hash-mismatch'
  | 'invalid-package'
  | 'manifest-mismatch'
  | 'bad-signature'
  | 'cancelled'
  | 'declined'
  | 'commit-failed'
  | 'activation-failed';

export class InstallError extends Error {
  constructor(readonly code: InstallErrorCode, message: string, readonly stage: InstallStage) {
    super(message);
    this.name = 'InstallError';
  }
}

/** What the package really contains, as read by the hardened `.kplugin` reader. */
export interface InspectedPackage {
  manifest: {
    id: string;
    version: string;
    kind: string;
    permissions: readonly Permission[];
    engines: { kekenik: string; api: number };
  };
  sha256: string;
}

export interface InstalledInfo {
  id: string;
  version: string;
  status: string;
  lastError?: string;
  /** Permissions the user granted to the installed version (code plugins). */
  consent?: { permissions: readonly Permission[] };
}

export interface InstallHost {
  get(id: string): InstalledInfo | undefined;
  install(bytes: Uint8Array, opts: { source: 'registry'; consent: Permission[] }): Promise<InstalledInfo>;
  rollback(id: string): Promise<void>;
}

export type SignatureVerdict = 'valid' | 'invalid' | 'unsupported';

export interface ConsentRequest {
  plugin: RegistryPlugin;
  version: RegistryVersion;
  /** The package as read from disk (never trust the registry text for what is displayed). */
  pkg: unknown;
  bytes: Uint8Array;
  /** `unverified` = no signature in the registry or the WebView cannot verify Ed25519: say so, do not fake it. */
  signature: 'verified' | 'unverified' | 'none';
  existing?: InstalledInfo;
  /** Permissions this version asks for that the installed version did not. */
  addedPermissions: Permission[];
}

export interface ConsentDecision {
  consent: Permission[];
  enableCodePlugins?: boolean;
}

export interface InstallDeps {
  appVersion: string;
  /** `<data>/cache/updates` — the only folder the native downloader writes to. */
  stagingDir: string;
  host: InstallHost;
  /** HTTPS download with progress / size cap / cancellation (`platform().updater.download`). */
  download(o: { url: string; dest: string; maxBytes: number; onProgress(p: { received: number; total: number }): void; signal?: AbortSignal }): Promise<{ size: number }>;
  /** Local registries: copy a package from the registry folder instead of downloading. */
  readLocalPackage?(relativePath: string): Promise<Uint8Array>;
  readFile(path: string): Promise<Uint8Array>;
  removeFile(path: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  inspect(bytes: Uint8Array): Promise<InspectedPackage>;
  sha256(bytes: Uint8Array): Promise<string>;
  verifySignature?(args: { digest: Uint8Array; signature: string; publicKey?: string }): Promise<SignatureVerdict>;
  confirm(req: ConsentRequest): Promise<ConsentDecision | null>;
  /** Tests only: throw from here to simulate a crash at the start of a stage. */
  fault?(stage: InstallStage): void | Promise<void>;
  /** Overridable URL policy (tests use a loopback server); production = https only. */
  urlAllowed?(url: string): boolean;
}

export interface InstallProgress {
  stage: InstallStage;
  /** 0..1 over the whole pipeline. */
  fraction: number;
  message: string;
}

export interface InstallRequest {
  plugin: RegistryPlugin;
  /** Pin a version; default = newest compatible. */
  version?: string;
  isLocalRegistry?: boolean;
}

export interface InstallOutcome {
  id: string;
  version: string;
  signature: 'verified' | 'unverified' | 'none';
  previousVersion?: string;
}

const STAGE_WEIGHT: Record<InstallStage, [number, number]> = {
  resolve: [0, 0.02],
  compatibility: [0.02, 0.04],
  download: [0.04, 0.7],
  verify: [0.7, 0.78],
  unpack: [0.78, 0.84],
  consent: [0.84, 0.88],
  commit: [0.88, 0.97],
  activate: [0.97, 1],
};
const STAGE_MESSAGE: Record<InstallStage, string> = {
  resolve: 'Resolving version…',
  compatibility: 'Checking compatibility…',
  download: 'Downloading…',
  verify: 'Verifying checksum…',
  unpack: 'Validating package…',
  consent: 'Waiting for confirmation…',
  commit: 'Installing…',
  activate: 'Activating…',
};
const SIZE_TOLERANCE = 1024;

/** Constant-time comparison of two hex strings (length is public). */
export function constantTimeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));
const stagedName = (plugin: RegistryPlugin, version: string): string => `plugin-${plugin.id}-${version}.zip`;

export async function runInstall(
  req: InstallRequest,
  deps: InstallDeps,
  onProgress: (p: InstallProgress) => void,
  signal?: AbortSignal,
): Promise<InstallOutcome> {
  const { plugin } = req;
  const staged = `${deps.stagingDir.replace(/\/+$/, '')}/${stagedName(plugin, req.version ?? plugin.latest)}`;
  let stagedExists = false;
  // Assigned inside the `enter` closure, hence the cast (TypeScript would narrow it to 'resolve').
  let stage = 'resolve' as InstallStage;
  const enter = async (s: InstallStage): Promise<void> => {
    stage = s;
    if (signal?.aborted) throw new InstallError('cancelled', 'Installation cancelled', s);
    onProgress({ stage: s, fraction: STAGE_WEIGHT[s][0], message: STAGE_MESSAGE[s] });
    await deps.fault?.(s);
  };
  const existing = deps.host.get(plugin.id);
  let committed = false;
  try {
    await enter('resolve');
    const picked = pickVersion(plugin, deps.appVersion, { pinned: req.version, satisfies });
    if (!picked.version) throw new InstallError('incompatible', picked.reason ?? 'No compatible version', 'resolve');
    const version = picked.version;
    const urlAllowed = deps.urlAllowed ?? ((u: string) => /^https:\/\//i.test(u));

    await enter('compatibility');
    if (version.size > MAX_PACKAGE_BYTES) throw new InstallError('too-large', 'The package is larger than 5 MiB', 'compatibility');
    if (!req.isLocalRegistry && !urlAllowed(version.url)) throw new InstallError('insecure-url', 'Packages can only be downloaded over https', 'compatibility');

    await enter('download');
    const maxBytes = Math.min(MAX_PACKAGE_BYTES, version.size + SIZE_TOLERANCE);
    let bytes: Uint8Array;
    try {
      if (req.isLocalRegistry) {
        if (!deps.readLocalPackage) throw new Error('Local registries are not supported here');
        bytes = await deps.readLocalPackage(version.url);
        if (bytes.length > maxBytes) throw new InstallError('too-large', 'The package is larger than the registry announced', 'download');
      } else {
        await deps.mkdir(deps.stagingDir);
        stagedExists = true; // from here on a partial file may exist
        const { size } = await deps.download({
          url: version.url,
          dest: staged,
          maxBytes,
          signal,
          onProgress: (p) => {
            const total = p.total > 0 ? p.total : version.size;
            const [from, to] = STAGE_WEIGHT.download;
            onProgress({ stage: 'download', fraction: from + (to - from) * Math.min(1, p.received / total), message: `Downloading… ${Math.round(Math.min(1, p.received / total) * 100)} %` });
          },
        });
        if (size > maxBytes) throw new InstallError('too-large', 'The download is larger than the registry announced', 'download');
        bytes = await deps.readFile(staged);
      }
    } catch (e) {
      if (e instanceof InstallError) throw e;
      if (signal?.aborted) throw new InstallError('cancelled', 'Installation cancelled', 'download');
      throw new InstallError('download-failed', `Download failed: ${e instanceof Error ? e.message : String(e)}`, 'download');
    }

    await enter('verify');
    if (Math.abs(bytes.length - version.size) > SIZE_TOLERANCE) {
      throw new InstallError('size-mismatch', `Package size ${bytes.length} B differs from the registry (${version.size} B)`, 'verify');
    }
    const digest = await deps.sha256(bytes);
    if (!constantTimeEqualHex(digest, version.sha256)) {
      throw new InstallError('hash-mismatch', 'The downloaded package does not match the checksum published in the registry. It was discarded.', 'verify');
    }
    let signature: 'verified' | 'unverified' | 'none' = 'none';
    if (version.signature) {
      const verdict = (await deps.verifySignature?.({ digest: hexToBytes(digest), signature: version.signature, publicKey: plugin.publisher.publicKey })) ?? 'unsupported';
      if (verdict === 'invalid') throw new InstallError('bad-signature', 'The package signature is invalid', 'verify');
      signature = verdict === 'valid' ? 'verified' : 'unverified';
    }

    await enter('unpack');
    let pkg: InspectedPackage;
    try {
      pkg = await deps.inspect(bytes);
    } catch (e) {
      throw new InstallError('invalid-package', e instanceof Error ? e.message : String(e), 'unpack');
    }
    const m = pkg.manifest;
    const problems: string[] = [];
    if (m.id !== plugin.id) problems.push(`id is "${m.id}", registry says "${plugin.id}"`);
    if (m.version !== version.version) problems.push(`version is ${m.version}, registry says ${version.version}`);
    if (m.kind !== version.kind) problems.push(`kind is ${m.kind}, registry says ${version.kind}`);
    if (!sameSet(m.permissions, version.permissions)) problems.push(`permissions [${m.permissions.join(', ')}] differ from the registry [${version.permissions.join(', ')}]`);
    if (m.engines.kekenik !== version.engines.kekenik || m.engines.api !== version.engines.api) problems.push('engines differ from the registry');
    if (pkg.sha256 !== digest) problems.push('internal checksum mismatch');
    if (problems.length) throw new InstallError('manifest-mismatch', `The package does not match its registry entry: ${problems.join('; ')}`, 'unpack');

    await enter('consent');
    const decision = await deps.confirm({
      plugin,
      version,
      pkg,
      bytes,
      signature,
      existing,
      addedPermissions: version.permissions.filter((p) => !existing?.consent?.permissions.includes(p)),
    });
    if (!decision) throw new InstallError('declined', 'Installation cancelled', 'consent');

    await enter('commit');
    const previousVersion = existing?.version;
    let record: InstalledInfo;
    try {
      record = await deps.host.install(bytes, { source: 'registry', consent: decision.consent });
      committed = true;
    } catch (e) {
      throw new InstallError('commit-failed', e instanceof Error ? e.message : String(e), 'commit');
    }

    await enter('activate');
    const after = deps.host.get(plugin.id) ?? record;
    if (after.status === 'error') {
      const why = after.lastError ?? 'the plugin failed to start';
      if (previousVersion && previousVersion !== version.version) {
        await deps.host.rollback(plugin.id).catch(() => undefined);
        throw new InstallError('activation-failed', `${plugin.displayName} ${version.version} failed to start (${why}); restored ${previousVersion}`, 'activate');
      }
      throw new InstallError('activation-failed', `${plugin.displayName} was installed but failed to start: ${why}`, 'activate');
    }
    onProgress({ stage: 'activate', fraction: 1, message: 'Done' });
    return { id: plugin.id, version: version.version, signature, ...(previousVersion ? { previousVersion } : {}) };
  } catch (e) {
    if (e instanceof InstallError) throw e;
    if (signal?.aborted) throw new InstallError('cancelled', 'Installation cancelled', stage);
    // An injected fault or an unexpected exception: report it against the stage it happened in.
    const message = e instanceof Error ? e.message : String(e);
    if (committed && existing && existing.version !== deps.host.get(plugin.id)?.version) await deps.host.rollback(plugin.id).catch(() => undefined);
    throw new InstallError(stage === 'commit' || stage === 'activate' ? 'commit-failed' : 'download-failed', message, stage);
  } finally {
    if (stagedExists) await deps.removeFile(staged).catch(() => undefined);
  }
}
