import type { Permission, PluginModule } from '../api/types';
import type { PluginManifest, PluginKind } from '../packaging/manifestTypes';
import type { PluginSource } from '../storage/repository';

/**
 * Lifecycle:
 *
 *   discovered ─▶ resolved ─▶ disabled | incompatible | blocked | enabled-inactive
 *   enabled-inactive ─▶ activating ─▶ active ─▶ deactivating ─▶ enabled-inactive
 *   any (non-terminal) ─▶ error      (activation failed / crashed; `enable` or `reload` retries)
 *
 * Declarative (Tier B) plugins have no code: once enabled they go straight to `active`.
 */
export type PluginStatus =
  | 'discovered'
  | 'resolved'
  | 'disabled'
  | 'incompatible'
  | 'blocked'
  | 'enabled-inactive'
  | 'activating'
  | 'active'
  | 'deactivating'
  | 'error';

const TRANSITIONS: Record<PluginStatus, readonly PluginStatus[]> = {
  discovered: ['resolved', 'error'],
  resolved: ['disabled', 'incompatible', 'blocked', 'enabled-inactive', 'active', 'error'],
  disabled: ['enabled-inactive', 'active', 'blocked', 'incompatible', 'error'],
  incompatible: ['resolved', 'disabled'],
  blocked: ['enabled-inactive', 'active', 'disabled', 'incompatible', 'error'],
  'enabled-inactive': ['activating', 'disabled', 'blocked', 'incompatible', 'error'],
  activating: ['active', 'error', 'deactivating', 'enabled-inactive'],
  active: ['deactivating', 'disabled', 'error'],
  deactivating: ['enabled-inactive', 'disabled', 'error'],
  error: ['enabled-inactive', 'activating', 'disabled', 'blocked', 'resolved', 'active'],
};

export const canTransition = (from: PluginStatus, to: PluginStatus): boolean => from === to || TRANSITIONS[from].includes(to);

/** What the Plugin Manager UI (Agent 03) reads. Plain data, safe to keep in a store. */
export interface PluginRecord {
  id: string;
  manifest: PluginManifest;
  kind: PluginKind;
  status: PluginStatus;
  enabled: boolean;
  source: PluginSource;
  version: string;
  previousVersion?: string;
  pinned: boolean;
  /** Why the plugin is `blocked`/`incompatible`/`error`. */
  reason?: string;
  /** Enabling/disabling this plugin only takes full effect after a restart (`needsReload`). */
  requiresReload: boolean;
  consent?: { permissions: Permission[]; grantedAt: number };
  /** Ids of enabled plugins that depend on this one. */
  dependents: string[];
  lastError?: string;
  /** Number of failures within the error-budget window. */
  recentFailures: number;
  /** Epoch ms of the installation (absent for virtual built-ins without state). */
  installedAt?: number;
  /** Duration of the last successful activation and the activation event that triggered it. */
  activationMs?: number;
  activatedBy?: string;
}

export interface PluginChangeEvent {
  id: string;
  type: 'added' | 'removed' | 'changed';
}

export class PluginError extends Error {
  constructor(readonly code: PluginErrorCode, message: string) {
    super(message);
    this.name = 'PluginError';
  }
}

export type PluginErrorCode =
  | 'not-found'
  | 'invalid-package'
  | 'incompatible'
  | 'code-plugins-disabled'
  | 'consent-required'
  | 'builtin-protected'
  | 'has-dependents'
  | 'activation-timeout'
  | 'activation-failed'
  | 'dependency'
  | 'safe-mode';

/** A built-in (Tier A) plugin: bundled TypeScript, lazy-loaded. */
export interface BuiltinPlugin {
  /** Raw manifest object; validated with `allowBuiltin`. `kind` must be `builtin`. */
  manifest: unknown;
  /** Dynamic `import()` of the plugin chunk — called only on activation. */
  load(): Promise<PluginModule<unknown> | { default: PluginModule<unknown> }>;
  /** Icon as SVG text or a `data:` URI (bundled), and README markdown — so the manager treats all tiers alike. */
  assets: { icon: string; readme: string; files?: Record<string, string> };
}

export const ACTIVATION_TIMEOUT_MS = 10_000;
export const DEACTIVATION_TIMEOUT_MS = 5_000;
export const ERROR_BUDGET = { failures: 3, windowMs: 10 * 60 * 1000 } as const;
