import { detachString } from '@/core/strings';
import { platform } from '@/app/services';
import { fileIndex } from '@/features/project/fileIndex';
import { tick } from '../types';

/**
 * Cheap local declaration index (fallback while the language server is not ready). Lazily scans `.cs` files in idle chunks —
 * only while a Search Everywhere session is open (the caller passes the session signal) — and caches per file by mtime.
 */
export interface LocalSymbol { name: string; kind: 'class' | 'interface' | 'struct' | 'enum' | 'record' | 'method' | 'property' | 'field'; path: string; line: number; container?: string }
interface CacheEntry { mtime: number; symbols: LocalSymbol[] }

const cache = new Map<string, CacheEntry>();
let scanning: Promise<void> | null = null;
let version = 0;
const MAX_BYTES = 512 * 1024;
const MAX_ENTRIES = 250_000;
let total = 0;

const TYPE_RE = /^\s*(?:\[[^\]]*\]\s*)*(?:(?:public|internal|private|protected|static|sealed|abstract|partial|readonly|unsafe|file|new|ref)\s+)*(class|struct|interface|enum|record)(?:\s+(?:class|struct))?\s+([\p{L}_][\p{L}\p{N}_]*)/u;
const MEMBER_RE = /^\s*(?:(?:public|internal|private|protected|static|virtual|override|abstract|async|sealed|extern|unsafe|new|partial|readonly)\s+)+[\p{L}\p{N}_<>\[\],.?\s]+?\s+([\p{L}_][\p{L}\p{N}_]*)\s*(\(|\{|=>|;|=)/u;

export function scanText(path: string, text: string): LocalSymbol[] {
  const out: LocalSymbol[] = [];
  let container: string | undefined;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.length > 400 || /^\s*(\/\/|\*|\/\*)/.test(l)) continue;
    const t = TYPE_RE.exec(l);
    if (t) {
      container = detachString(t[2]);
      out.push({ name: container, kind: t[1] as LocalSymbol['kind'], path, line: i + 1 });
      continue;
    }
    const m = MEMBER_RE.exec(l);
    if (m && !/^(if|for|while|switch|return|using|foreach|lock|catch)$/.test(m[1])) {
      out.push({ name: detachString(m[1]), kind: m[2] === '(' ? 'method' : m[2] === ';' || m[2] === '=' ? 'field' : 'property', path, line: i + 1, container });
    }
  }
  return out;
}

async function scan(signal: AbortSignal): Promise<void> {
  const fs = platform().fs;
  const files = fileIndex.files().filter((f) => f.endsWith('.cs'));
  const dec = new TextDecoder('utf-8');
  let n = 0;
  for (const rel of files) {
    if (signal.aborted || total > MAX_ENTRIES) return;
    const abs = fileIndex.absolute(rel);
    try {
      const st = await fs.stat(abs);
      const mtime = st?.mtimeMs ?? 0;
      const prev = cache.get(abs);
      if (prev && prev.mtime === mtime) continue;
      if (st && st.size > MAX_BYTES) continue;
      const symbols = scanText(abs, dec.decode(await fs.readBytes(abs)));
      total += symbols.length - (prev?.symbols.length ?? 0);
      cache.set(abs, { mtime, symbols });
      version++;
    } catch {
      /* unreadable file: skip */
    }
    if (++n % 25 === 0) await tick();
  }
}

export const typeIndex = {
  /** Starts (or continues) the idle scan for this session; resolves when finished or aborted. */
  ensure(signal: AbortSignal): Promise<void> {
    scanning ??= scan(signal).finally(() => (scanning = null));
    return scanning;
  },
  get version(): number { return version; },
  all(): LocalSymbol[] {
    const out: LocalSymbol[] = [];
    for (const e of cache.values()) out.push(...e.symbols);
    return out;
  },
  invalidate(path: string): void { cache.delete(path); },
  clear(): void { cache.clear(); total = 0; version++; },
};
