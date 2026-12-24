import { create } from 'zustand';

/**
 * Observability for the language-feature pipeline (shown in Services ▸ Output ▸ Language Features).
 * Everything is bounded: 20 requests per feature, 300 distinct configuration sections, one provider record per feature.
 */
export type FeatureId =
  | 'inlayHints' | 'codeLens' | 'semanticTokens' | 'completion' | 'hover' | 'signatureHelp'
  | 'rename' | 'codeActions' | 'folding' | 'formatting';

export interface FeatureInfo {
  id: FeatureId;
  label: string;
  /** LSP methods that belong to the feature (the first one is the capability that is checked). */
  methods: readonly string[];
}

export const FEATURES: readonly FeatureInfo[] = [
  { id: 'inlayHints', label: 'Inlay hints', methods: ['textDocument/inlayHint', 'inlayHint/resolve'] },
  { id: 'codeLens', label: 'Code lens', methods: ['textDocument/codeLens', 'codeLens/resolve'] },
  { id: 'semanticTokens', label: 'Semantic tokens', methods: ['textDocument/semanticTokens/full', 'textDocument/semanticTokens/full/delta', 'textDocument/semanticTokens/range'] },
  { id: 'completion', label: 'Completion', methods: ['textDocument/completion', 'completionItem/resolve'] },
  { id: 'hover', label: 'Hover', methods: ['textDocument/hover'] },
  { id: 'signatureHelp', label: 'Signature help', methods: ['textDocument/signatureHelp'] },
  { id: 'rename', label: 'Rename', methods: ['textDocument/rename', 'textDocument/prepareRename'] },
  { id: 'codeActions', label: 'Code actions', methods: ['textDocument/codeAction', 'codeAction/resolve'] },
  { id: 'folding', label: 'Folding', methods: ['textDocument/foldingRange'] },
  { id: 'formatting', label: 'Formatting', methods: ['textDocument/formatting', 'textDocument/rangeFormatting', 'textDocument/onTypeFormatting'] },
];

const BY_METHOD = new Map<string, FeatureId>();
for (const f of FEATURES) for (const m of f.methods) BY_METHOD.set(m, f.id);

export const featureOf = (method: string): FeatureId | undefined => BY_METHOD.get(method);

export interface RequestRecord {
  t: number;
  method: string;
  params: string;
  ms: number;
  /** Array length / item count; null when the result has no natural count. */
  count: number | null;
  error?: string;
  /** Cancelled or superseded by a newer request: expected, not a failure. */
  cancelled?: boolean;
}

export interface ProviderRecord {
  registered: boolean;
  languages: string[];
  note?: string;
}

export interface ConfigRecord { section: string; value: unknown; known: boolean; t: number }

interface TelemetryState {
  version: number;
  providers: Partial<Record<FeatureId, ProviderRecord>>;
}
export const useFeatureTelemetry = create<TelemetryState>(() => ({ version: 0, providers: {} }));

const RING = 20;
const rings = new Map<FeatureId, RequestRecord[]>();
const configs = new Map<string, ConfigRecord>();
const bump = (): void => useFeatureTelemetry.setState((s) => ({ version: s.version + 1 }));
let pending = false;
/** UI refresh is coalesced: a burst of requests costs at most one render per animation frame. */
function scheduleBump(): void {
  if (pending) return;
  pending = true;
  setTimeout(() => {
    pending = false;
    bump();
  }, 250);
}

export function summarizeParams(params: unknown): string {
  if (!params || typeof params !== 'object') return '';
  const p = params as { textDocument?: { uri?: string }; range?: { start: { line: number }; end: { line: number } }; position?: { line: number; character: number } };
  const parts: string[] = [];
  if (p.textDocument?.uri) parts.push(decodeURIComponent(p.textDocument.uri.split('/').pop() ?? ''));
  if (p.range) parts.push(`lines ${p.range.start.line + 1}–${p.range.end.line + 1}`);
  if (p.position) parts.push(`@${p.position.line + 1}:${p.position.character + 1}`);
  return parts.join(' ');
}

export function countResult(res: unknown): number | null {
  if (Array.isArray(res)) return res.length;
  if (res && typeof res === 'object') {
    const r = res as { items?: unknown[]; data?: unknown[]; edits?: unknown[] };
    if (Array.isArray(r.items)) return r.items.length;
    if (Array.isArray(r.data)) return r.data.length;
  }
  return res === null || res === undefined ? 0 : null;
}

export function recordRequest(feature: FeatureId, rec: RequestRecord): void {
  let ring = rings.get(feature);
  if (!ring) rings.set(feature, (ring = []));
  ring.push(rec);
  if (ring.length > RING) ring.shift();
  scheduleBump();
}

export const lastRequests = (feature: FeatureId): readonly RequestRecord[] => rings.get(feature) ?? [];

export function setProvider(feature: FeatureId, rec: ProviderRecord): void {
  useFeatureTelemetry.setState((s) => ({ providers: { ...s.providers, [feature]: rec }, version: s.version + 1 }));
}

export function clearProviders(): void {
  useFeatureTelemetry.setState((s) => ({ providers: {}, version: s.version + 1 }));
  configs.clear();
}

export function recordConfig(section: string, value: unknown, known: boolean): void {
  configs.set(section, { section, value, known, t: Date.now() });
  if (configs.size > 300) configs.delete(configs.keys().next().value as string);
  scheduleBump();
}
export const configRequests = (): ConfigRecord[] => Array.from(configs.values());

export function clearTelemetry(): void {
  rings.clear();
  configs.clear();
  bump();
}
