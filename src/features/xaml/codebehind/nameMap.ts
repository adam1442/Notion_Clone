import { Emitter } from '@/core/events';
import { debounce } from '@/core/async';
import { normalizeKey } from '@/platform/path';
import { DEFAULT_PROJECT_SETTINGS, WpfProject } from '../project/core/project';
import type { ProjEnv } from '../project/core/project';
import { elementXType } from '../project/core/xtypes';
import { getRuntime, type WpfRuntime } from '../project/runtime/service';
import type { Catalog } from '../catalog/catalog';
import { clrNameOf } from './clr';
import { getHostEnsurer } from './hostBridge';
import { extractNames, signatureOf } from './names';
import { getCodeBehindSettings } from './settings';
import type { NameExtraction, ResolvedElementType, XamlNameInfo } from './types';

export interface XamlNameMap {
  csPath: string;
  xamlPath: string;
  /** Full `x:Class`. */
  className: string;
  simpleName: string;
  names: Map<string, XamlNameInfo>;
  nameSet: ReadonlySet<string>;
  signature: string;
  truncated: boolean;
  project: WpfProject;
  projectVersion: number;
  extraction: NameExtraction;
}

const cache = new Map<string, XamlNameMap | null>();
const negativeAt = new Map<string, number>();
const inflight = new Map<string, Promise<XamlNameMap | null>>();
const changed = new Emitter<string>();
let started = false;

/** The WPF runtime, starting the XAML host chunk first when needed. */
export async function ensureRuntime(): Promise<WpfRuntime | null> {
  const ensure = getHostEnsurer();
  if (!getRuntime() && ensure) await ensure();
  return getRuntime();
}

const csKey = (p: string): string => normalizeKey(p);
const isCodeBehindName = (p: string): boolean => /\.xaml\.cs$/i.test(p);

/** csFile → XAML paths whose `x:Class` has a part in that file (rebuilt when the project index changes). */
const pairIndexes = new WeakMap<WpfProject, { version: number; byCs: Map<string, string[]> }>();
function pairIndex(p: WpfProject): Map<string, string[]> {
  const hit = pairIndexes.get(p);
  if (hit && hit.version === p.version) return hit.byCs;
  const byCs = new Map<string, string[]>();
  for (const x of p.xamlPaths()) {
    const doc = p.xamlDoc(x);
    const cls = doc ? p.classOf(doc) : undefined;
    if (!cls) continue;
    for (const part of cls.parts) {
      const k = csKey(part.file);
      byCs.set(k, [...(byCs.get(k) ?? []), x]);
    }
  }
  pairIndexes.set(p, { version: p.version, byCs });
  return byCs;
}

export function typeResolver(env: ProjEnv): (el: import('../parser/types').XamlElement) => ResolvedElementType {
  return (el) => {
    const x = elementXType(env, el);
    const typeName = el.isPropertyElement ? el.ownerName : el.name.local;
    if (!x) return { typeName, kind: 'unknown' };
    if (x.kind === 'cat') return { typeName: x.type.name, clr: clrNameOf(env.cat, x.type), kind: 'catalog', catalogType: x.type };
    return { typeName: x.info.name, clr: x.info.fullName, kind: 'local', localFullName: x.info.fullName };
  };
}

export function eventResolver(env: ProjEnv): (el: import('../parser/types').XamlElement) => ReadonlySet<string> | undefined {
  const byType = new Map<string, ReadonlySet<string>>();
  return (el) => {
    const x = elementXType(env, el);
    if (!x || x.kind !== 'cat') return undefined;
    let s = byType.get(x.type.name);
    if (!s) byType.set(x.type.name, (s = new Set(env.cat.events(x.type).keys())));
    return s;
  };
}

export function envOf(p: WpfProject, xamlPath: string, cat: Catalog): ProjEnv | undefined {
  const doc = p.xamlDoc(xamlPath);
  return doc ? { p, path: xamlPath, doc, cat, settings: DEFAULT_PROJECT_SETTINGS } : undefined;
}

/** Extraction of one project XAML file (shared by the map, the signature trigger and the Project Load view). */
export function extractFor(rt: WpfRuntime, p: WpfProject, xamlPath: string): NameExtraction | undefined {
  const env = envOf(p, xamlPath, rt.catalog);
  if (!env) return undefined;
  return extractNames(env.doc, xamlPath, { resolve: typeResolver(env), eventNames: eventResolver(env) });
}

async function build(csPath: string): Promise<XamlNameMap | null> {
  if (!getCodeBehindSettings().fallback) return null;
  let rt = getRuntime();
  if (!rt && isCodeBehindName(csPath)) rt = await ensureRuntime();
  if (!rt) return null;
  const p = await rt.ensureProject(csPath);
  if (!p) return null;
  let xamlPath = pairIndex(p).get(csKey(csPath))?.[0];
  if (!xamlPath && isCodeBehindName(csPath)) {
    const conv = csPath.slice(0, -3);
    if (!p.hasXaml(conv)) {
      const t = await rt.readText(conv);
      if (t !== undefined) p.setXaml(conv, t);
    }
    if (p.hasXaml(conv)) xamlPath = conv;
  }
  if (!xamlPath) return null;
  const ex = extractFor(rt, p, xamlPath);
  if (!ex?.className) return null;
  const names = new Map(ex.names.map((n) => [n.name, n] as const));
  return {
    csPath, xamlPath, className: ex.className, simpleName: ex.className.slice(ex.className.lastIndexOf('.') + 1), names, nameSet: new Set(names.keys()),
    signature: signatureOf(ex), truncated: ex.truncated, project: p, projectVersion: p.version, extraction: ex,
  };
}

export const nameMaps = {
  onDidChange: changed.event,

  /** Cached map (possibly slightly stale); never blocks. */
  get(csPath: string): XamlNameMap | null {
    return cache.get(csKey(csPath)) ?? null;
  },

  /** Resolves (and caches) the map for a code-behind file; null when the file has no paired XAML / the layer is off. */
  ensure(csPath: string): Promise<XamlNameMap | null> {
    const k = csKey(csPath);
    const hit = cache.get(k);
    if (hit && hit.project.version === hit.projectVersion) return Promise.resolve(hit);
    if (hit === null && Date.now() - (negativeAt.get(k) ?? 0) < 30_000) return Promise.resolve(null);
    const running = inflight.get(k);
    if (running) return running;
    const job = build(csPath)
      .catch(() => null)
      .then((m) => {
        const prev = cache.get(k);
        cache.set(k, m);
        if (!m) negativeAt.set(k, Date.now());
        inflight.delete(k);
        if ((prev?.signature ?? null) !== (m?.signature ?? null) || (!prev) !== (!m)) changed.fire(csPath);
        return m;
      });
    inflight.set(k, job);
    return job;
  },

  /** Subscribes to project index changes; maps of open files are recomputed (debounced) and listeners notified on real changes. */
  start(rt: WpfRuntime): void {
    if (started) return;
    started = true;
    const refresh = debounce(() => {
      for (const [k, m] of cache) {
        if (m && m.project.version !== m.projectVersion) void nameMaps.ensure(m.csPath);
        else if (!m) negativeAt.delete(k);
      }
    }, 500);
    rt.onDidChange(refresh);
  },

  drop(csPath: string): void {
    cache.delete(csKey(csPath));
  },

  /** All maps currently cached for a project (for the Project Load view and verification). */
  forProject(p: WpfProject): XamlNameMap[] {
    return [...cache.values()].filter((m): m is XamlNameMap => !!m && m.project === p);
  },
};

export function positionOf(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let last = 0;
  for (let i = text.indexOf('\n'); i >= 0 && i < offset; i = text.indexOf('\n', i + 1)) {
    line++;
    last = i + 1;
  }
  return { line, column: offset - last + 1 };
}
