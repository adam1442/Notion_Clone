// DEMO — heuristic. A fake C# language server in a Web Worker speaking real JSON-RPC. UI test harness only.
import { JsonRpcConnection, RpcError, ErrorCodes } from '../rpc/jsonrpc';
import { textHash } from '../textHash';
import { generatedNameDiagnostics } from './demoXaml';
import { DEMO_LEGEND, TYPE_KINDS, baseTypeNames, diagnose, foldingRanges, formatLineEdits, scanDecls, semanticTokens, unusedUsings, type Decl, type DeclKind } from './demoAnalysis';
import { IDENT, applyChange, eolOf, lex, lineStarts, offsetAt, positionAt, rangeOf, splitLines, wordAt, type Pos, type Rng } from './demoText';

interface Doc { uri: string; text: string; version: number; open: boolean; rev: number }
const docs = new Map<string, Doc>();
const declCache = new Map<string, { rev: number; decls: Decl[] }>();
let revCounter = 0;
let inbound: ((json: string) => void) | null = null;
const FOOT = '\n\n---\n*(demo server)*';
const post = (m: unknown): void => (self as unknown as Worker).postMessage(m);
const conn = new JsonRpcConnection({ send: (json) => post({ type: 'rpc', json }), onMessage: (cb) => ((inbound = cb), () => void (inbound = null)) });
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const log = (type: number, message: string): void => conn.sendNotification('window/logMessage', { type, message: `[DEMO] ${message}` });

self.onmessage = (e: MessageEvent<{ type: string; json?: string; files?: { uri: string; text: string }[]; uri?: string; text?: string | null }>) => {
  const m = e.data;
  if (m.type === 'rpc' && m.json) inbound?.(m.json);
  else if (m.type === 'files') for (const f of m.files ?? []) setDoc(f.uri, f.text, 0, false);
  else if (m.type === 'file-changed' && m.uri) {
    const d = docs.get(m.uri);
    if (m.text == null) docs.delete(m.uri);
    else if (!d?.open) setDoc(m.uri, m.text, 0, false);
  }
};

function setDoc(uri: string, text: string, version: number, open: boolean): Doc {
  const d: Doc = { uri, text, version, open, rev: ++revCounter };
  docs.set(uri, d);
  return d;
}
const declsOf = (d: Doc): Decl[] => {
  const c = declCache.get(d.uri);
  if (c && c.rev === d.rev) return c.decls;
  const decls = scanDecls(d.uri, d.text);
  declCache.set(d.uri, { rev: d.rev, decls });
  return decls;
};
const allDecls = (): Decl[] => Array.from(docs.values()).flatMap(declsOf);
const need = (uri: string): Doc => {
  const d = docs.get(uri);
  if (!d) throw new RpcError(ErrorCodes.InvalidParams, `Unknown document ${uri}`);
  return d;
};
const nameRange = (d: Decl): Rng => ({ start: { line: d.line, character: d.col }, end: { line: d.line, character: d.col + d.name.length } });
const lineLen = (d: Doc, line: number): number => splitLines(d.text)[line]?.length ?? 0;
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- lifecycle ----------
conn.onRequest('initialize', () => ({
  serverInfo: { name: 'DEMO — heuristic server', version: '0.1.0' },
  capabilities: {
    positionEncoding: 'utf-16',
    textDocumentSync: { openClose: true, change: 2, save: { includeText: false } },
    completionProvider: { triggerCharacters: ['.'], resolveProvider: true },
    hoverProvider: true,
    signatureHelpProvider: { triggerCharacters: ['(', ','], retriggerCharacters: [')'] },
    definitionProvider: true,
    implementationProvider: true,
    referencesProvider: true,
    callHierarchyProvider: true,
    typeHierarchyProvider: true,
    codeLensProvider: { resolveProvider: true },
    documentHighlightProvider: true,
    documentSymbolProvider: true,
    workspaceSymbolProvider: true,
    codeActionProvider: { codeActionKinds: ['quickfix', 'refactor', 'source.organizeImports'] },
    documentFormattingProvider: true,
    renameProvider: { prepareProvider: true },
    foldingRangeProvider: true,
    selectionRangeProvider: true,
    semanticTokensProvider: { legend: DEMO_LEGEND, full: true, range: true },
    inlayHintProvider: true,
    diagnosticProvider: { identifier: 'demo', interFileDependencies: true, workspaceDiagnostics: true },
    executeCommandProvider: { commands: ['demo.noop'] },
  },
}));
conn.onNotification('initialized', () => {
  log(3, 'DEMO — heuristic server ready. Results are regex-based and only exercise the client stack.');
  void conn.sendRequest('client/registerCapability', { registrations: [{ id: 'demo-watch', method: 'workspace/didChangeWatchedFiles', registerOptions: { watchers: [{ globPattern: '**/*.cs' }] } }] }).catch(() => undefined);
});
conn.onRequest('shutdown', () => null);
conn.onNotification('exit', () => self.close());
conn.onRequest('workspace/executeCommand', () => null);

const startIndexing = async (): Promise<void> => {
  const token = 'demo-index';
  await conn.sendRequest('window/workDoneProgress/create', { token }).catch(() => undefined);
  conn.sendNotification('$/progress', { token, value: { kind: 'begin', title: 'Indexing', message: 'Scanning solution', percentage: 0 } });
  const names = Array.from(docs.keys()).map((u) => decodeURIComponent(u.slice(u.lastIndexOf('/') + 1)));
  for (let i = 1; i <= 5; i++) {
    await sleep(350);
    conn.sendNotification('$/progress', { token, value: { kind: 'report', message: names[i % Math.max(1, names.length)] ?? 'projects', percentage: i * 20 } });
  }
  conn.sendNotification('$/progress', { token, value: { kind: 'end' } });
  conn.sendNotification('workspace/projectInitializationComplete', {});
  for (const m of ['workspace/semanticTokens/refresh', 'workspace/inlayHint/refresh', 'workspace/diagnostic/refresh']) void conn.sendRequest(m, null).catch(() => undefined);
};
let indexing = false;
const open = (): void => {
  if (indexing) return;
  indexing = true;
  void startIndexing();
};
conn.onNotification('solution/open', open);
conn.onNotification('project/open', open);

// ---------- sync (validated) ----------
conn.onNotification<{ textDocument: { uri: string; text: string; version: number } }>('textDocument/didOpen', (p) => void setDoc(p.textDocument.uri, p.textDocument.text, p.textDocument.version, true));
conn.onNotification<{ textDocument: { uri: string } }>('textDocument/didClose', (p) => {
  const d = docs.get(p.textDocument.uri);
  if (d) d.open = false;
});
conn.onNotification<{ textDocument: { uri: string; version: number }; contentChanges: { range?: Rng; text: string }[]; kekenikValidation?: { length: number; hash: number } }>('textDocument/didChange', (p) => {
  const d = docs.get(p.textDocument.uri);
  if (!d) return log(1, `didChange for unopened ${p.textDocument.uri}`);
  let text = d.text;
  for (const c of p.contentChanges) text = applyChange(text, c);
  d.text = text;
  d.version = p.textDocument.version;
  d.rev = ++revCounter;
  const v = p.kekenikValidation;
  if (v && (v.length !== text.length || v.hash !== textHash(text))) {
    const msg = `SYNC MISMATCH in ${p.textDocument.uri}: client length ${v.length}, server ${text.length}`;
    log(1, msg);
    conn.sendNotification('window/showMessage', { type: 1, message: msg });
  }
});

// ---------- diagnostics ----------
const toDiag = (d: ReturnType<typeof diagnose>[number]): unknown => ({ range: d.range, severity: d.severity, code: d.code, source: 'demo', message: d.message, tags: d.tags });
const reportFor = (d: Doc): unknown[] => {
  const decls = allDecls();
  const extra = /\.xaml\.cs$/i.test(d.uri) ? generatedNameDiagnostics(d.text, new Set(decls.map((x) => x.name))) : [];
  return [...diagnose(d.text, decls), ...extra].map(toDiag);
};
conn.onRequest<{ textDocument: { uri: string }; previousResultId?: string }, unknown>('textDocument/diagnostic', (p) => {
  const d = need(p.textDocument.uri);
  const resultId = `${d.rev}:${revCounter}`;
  return p.previousResultId === resultId ? { kind: 'unchanged', resultId } : { kind: 'full', resultId, items: reportFor(d) };
});
// Streams file batches through `$/progress` when the client sends a partialResultToken (D39), else answers in one piece.
conn.onRequest<{ partialResultToken?: string | number }, unknown>('workspace/diagnostic', async (p) => {
  const items = Array.from(docs.values(), (d) => ({ uri: d.uri, version: d.open ? d.version : null, kind: 'full', items: reportFor(d) }));
  if (p?.partialResultToken == null) return { items };
  for (let i = 0; i < items.length; i += 4) {
    conn.sendNotification('$/progress', { token: p.partialResultToken, value: { items: items.slice(i, i + 4) } });
    await sleep(15);
  }
  return { items: [] };
});

// ---------- semantic tokens / folding / formatting / selection ----------
conn.onRequest<{ textDocument: { uri: string } }, unknown>('textDocument/semanticTokens/full', (p) => {
  const d = need(p.textDocument.uri);
  return { resultId: String(d.rev), data: semanticTokens(d.text, allDecls()) };
});
conn.onRequest<{ textDocument: { uri: string }; range: Rng }, unknown>('textDocument/semanticTokens/range', (p) => ({ data: semanticTokens(need(p.textDocument.uri).text, allDecls(), p.range.start.line, p.range.end.line) }));
conn.onRequest<{ textDocument: { uri: string } }, unknown>('textDocument/foldingRange', (p) => foldingRanges(need(p.textDocument.uri).text));
conn.onRequest<{ textDocument: { uri: string }; options: { tabSize: number; insertSpaces: boolean } }, unknown>('textDocument/formatting', (p) => {
  const d = need(p.textDocument.uri);
  const indent = p.options.insertSpaces ? ' '.repeat(p.options.tabSize) : '\t';
  return formatLineEdits(d.text, indent).map((e) => ({ range: { start: { line: e.line, character: e.from }, end: { line: e.line, character: e.to } }, newText: e.text }));
});
conn.onRequest<{ textDocument: { uri: string }; positions: Pos[] }, unknown>('textDocument/selectionRange', (p) => {
  const d = need(p.textDocument.uri);
  const st = lineStarts(d.text);
  const { masked } = lex(d.text);
  const pairs: [number, number][] = [];
  const stack: number[] = [];
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] === '{') stack.push(i);
    else if (masked[i] === '}' && stack.length) pairs.push([stack.pop() as number, i + 1]);
  }
  return p.positions.map((pos) => {
    const off = offsetAt(d.text, st, pos);
    const chain: Rng[] = [];
    const w = wordAt(d.text, off);
    if (w) chain.push(rangeOf(st, w.start, w.end));
    const ln = splitLines(d.text)[pos.line] ?? '';
    chain.push({ start: { line: pos.line, character: ln.length - ln.trimStart().length }, end: { line: pos.line, character: ln.trimEnd().length } });
    for (const [a, b] of pairs.filter(([a, b]) => a <= off && off <= b).sort((x, y) => x[1] - x[0] - (y[1] - y[0]))) chain.push(rangeOf(st, a, b));
    chain.push(rangeOf(st, 0, d.text.length));
    let parent: unknown;
    for (let i = chain.length - 1; i >= 0; i--) parent = { range: chain[i], parent };
    return parent;
  });
});

// ---------- symbols ----------
const SYMBOL_KIND: Record<DeclKind, number> = { namespace: 3, class: 5, struct: 23, interface: 11, enum: 10, record: 5, method: 6, constructor: 9, property: 7, field: 8, enumMember: 22 };
interface SymNode { name: string; detail: string; kind: number; range: Rng; selectionRange: Rng; children: SymNode[] }
conn.onRequest<{ textDocument: { uri: string } }, SymNode[]>('textDocument/documentSymbol', (p) => {
  const d = need(p.textDocument.uri);
  const roots: SymNode[] = [];
  const stack: { n: SymNode; d: Decl }[] = [];
  for (const decl of [...declsOf(d)].sort((a, b) => a.line - b.line || a.col - b.col)) {
    while (stack.length && !(stack[stack.length - 1].d.endLine >= decl.line && (stack[stack.length - 1].d.line < decl.line || decl.container === stack[stack.length - 1].d.name))) stack.pop();
    const n: SymNode = { name: decl.name, detail: decl.detail, kind: SYMBOL_KIND[decl.kind], range: { start: { line: decl.line, character: 0 }, end: { line: decl.endLine, character: lineLen(d, decl.endLine) } }, selectionRange: nameRange(decl), children: [] };
    (stack.length ? stack[stack.length - 1].n.children : roots).push(n);
    stack.push({ n, d: decl });
  }
  return roots;
});
conn.onRequest<{ query: string }, unknown>('workspace/symbol', (p) => {
  const q = p.query.toLowerCase();
  const fuzzy = (s: string): boolean => {
    let i = 0;
    for (const ch of s.toLowerCase()) if (ch === q[i]) i++;
    return i === q.length;
  };
  return allDecls().filter((x) => x.kind !== 'enumMember' && fuzzy(x.name)).slice(0, 100).map((x) => ({ name: x.name, kind: SYMBOL_KIND[x.kind], containerName: x.container ?? x.ns, location: { uri: x.uri, range: nameRange(x) } }));
});

// ---------- navigation ----------
const identRe = (name: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}_\\u200c])${escapeRe(name)}(?![\\p{L}\\p{N}_\\u200c])`, 'gu');
const findRefs = (name: string): { uri: string; range: Rng; doc: Doc }[] => {
  const out: { uri: string; range: Rng; doc: Doc }[] = [];
  for (const d of docs.values()) {
    const st = lineStarts(d.text);
    for (const m of lex(d.text).masked.matchAll(identRe(name))) out.push({ uri: d.uri, range: rangeOf(st, m.index, m.index + name.length), doc: d });
  }
  return out;
};
const wordIn = (d: Doc, pos: Pos): { word: string; start: number; end: number; prev: string } | null => {
  const off = offsetAt(d.text, lineStarts(d.text), pos);
  const w = wordAt(d.text, off);
  return w ? { ...w, prev: d.text[w.start - 1] ?? '' } : null;
};
const declsFor = (name: string, prev: string, uri: string): Decl[] => {
  const all = allDecls().filter((x) => x.name === name && x.kind !== 'namespace');
  const pick = prev === '.' ? all.filter((x) => !TYPE_KINDS.has(x.kind)) : all.filter((x) => TYPE_KINDS.has(x.kind));
  const list = pick.length ? pick : all;
  return [...list].sort((a, b) => Number(b.uri === uri) - Number(a.uri === uri));
};
conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/definition', (p) => {
  const d = need(p.textDocument.uri);
  const w = wordIn(d, p.position);
  if (!w) return null;
  const ds = declsFor(w.word, w.prev, d.uri).slice(0, 8);
  return ds.map((x) => ({ originSelectionRange: rangeOf(lineStarts(d.text), w.start, w.end), targetUri: x.uri, targetRange: { start: { line: x.line, character: 0 }, end: { line: x.endLine, character: 0 } }, targetSelectionRange: nameRange(x) }));
});
conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/implementation', (p) => {
  const d = need(p.textDocument.uri);
  const w = wordIn(d, p.position);
  if (!w) return null;
  const target = declsFor(w.word, w.prev, d.uri)[0];
  if (!target) return null;
  const impls = allDecls().filter((x) => (target.kind === 'interface' ? TYPE_KINDS.has(x.kind) && new RegExp(`:[^{]*\\b${escapeRe(target.name)}\\b`).test(x.header) : false));
  if (target.kind === 'method' && target.container) {
    const ifaceImpls = allDecls().filter((x) => TYPE_KINDS.has(x.kind) && new RegExp(`:[^{]*\\b${escapeRe(target.container as string)}\\b`).test(x.header));
    return ifaceImpls.flatMap((t) => allDecls().filter((m) => m.container === t.name && m.name === target.name)).map((m) => ({ uri: m.uri, range: nameRange(m) }));
  }
  return (impls.length ? impls : [target]).map((x) => ({ uri: x.uri, range: nameRange(x) }));
});
conn.onRequest<{ textDocument: { uri: string }; position: Pos; context?: { includeDeclaration: boolean } }, unknown>('textDocument/references', (p) => {
  const w = wordIn(need(p.textDocument.uri), p.position);
  if (!w) return null;
  const declKeys = new Set(allDecls().filter((x) => x.name === w.word).map((x) => `${x.uri}:${x.line}:${x.col}`));
  return findRefs(w.word).filter((r) => p.context?.includeDeclaration !== false || !declKeys.has(`${r.uri}:${r.range.start.line}:${r.range.start.character}`)).map((r) => ({ uri: r.uri, range: r.range }));
});
// ---------- call hierarchy / type hierarchy / code lens (heuristic, D39) ----------
const HIER_KIND: Record<DeclKind, number> = { namespace: 3, class: 5, struct: 23, interface: 11, enum: 10, record: 5, method: 6, constructor: 9, property: 7, field: 8, enumMember: 22 };
interface HItem { name: string; kind: number; detail?: string; uri: string; range: Rng; selectionRange: Rng; data?: unknown }
const hItem = (x: Decl): HItem => ({ name: x.name, kind: HIER_KIND[x.kind], detail: x.container ?? x.ns, uri: x.uri, range: { start: { line: x.line, character: 0 }, end: { line: x.endLine, character: 0 } }, selectionRange: nameRange(x), data: { line: x.line, col: x.col } });
const CALLABLE: ReadonlySet<DeclKind> = new Set(['method', 'constructor', 'property']);
const posKey = (uri: string, line: number, ch: number): string => `${uri}:${line}:${ch}`;
const declAt = (uri: string, line: number): Decl | undefined => allDecls().filter((x) => x.uri === uri && x.line === line).sort((a, b) => b.col - a.col)[0];
/** Innermost callable declaration containing `line`. */
const enclosing = (uri: string, line: number): Decl | undefined => allDecls().filter((x) => x.uri === uri && CALLABLE.has(x.kind) && x.line <= line && line <= x.endLine).sort((a, b) => b.line - a.line)[0];
const CALL_KEYWORDS = new Set(['if', 'for', 'foreach', 'while', 'switch', 'catch', 'using', 'lock', 'return', 'nameof', 'typeof', 'sizeof', 'new', 'await', 'when', 'fixed', 'checked', 'unchecked', 'default']);

conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/prepareCallHierarchy', (p) => {
  const d = need(p.textDocument.uri);
  const w = wordIn(d, p.position);
  if (!w) return null;
  const target = declsFor(w.word, w.prev, d.uri).find((x) => CALLABLE.has(x.kind) || x.kind === 'constructor');
  return target ? [hItem(target)] : null;
});
conn.onRequest<{ item: HItem }, unknown>('callHierarchy/incomingCalls', (p) => {
  const declKeys = new Set(allDecls().filter((x) => x.name === p.item.name).map((x) => posKey(x.uri, x.line, x.col)));
  const groups = new Map<string, { from: Decl; ranges: Rng[] }>();
  for (const r of findRefs(p.item.name)) {
    if (declKeys.has(posKey(r.uri, r.range.start.line, r.range.start.character))) continue;
    const from = enclosing(r.uri, r.range.start.line);
    if (!from) continue;
    const key = posKey(from.uri, from.line, from.col);
    const g = groups.get(key) ?? { from, ranges: [] };
    g.ranges.push(r.range);
    groups.set(key, g);
  }
  return Array.from(groups.values(), (g) => ({ from: hItem(g.from), fromRanges: g.ranges }));
});
conn.onRequest<{ item: HItem }, unknown>('callHierarchy/outgoingCalls', (p) => {
  const d = need(p.item.uri);
  const st = lineStarts(d.text);
  const masked = lex(d.text).masked;
  const from = offsetAt(d.text, st, { line: p.item.range.start.line, character: 0 });
  const to = offsetAt(d.text, st, { line: p.item.range.end.line + 1, character: 0 });
  const own = p.item.selectionRange.start;
  const groups = new Map<string, { to: Decl; ranges: Rng[] }>();
  const re = new RegExp(`(${IDENT})\\s*(?:<[^<>()]*>)?\\s*\\(`, 'gu');
  for (const m of masked.slice(from, to).matchAll(re)) {
    const name = m[1];
    if (CALL_KEYWORDS.has(name)) continue;
    const at = from + m.index;
    const pos = positionAt(st, at);
    if (pos.line === own.line && pos.character === own.character) continue; // the declaration's own name
    const prev = d.text[at - 1] ?? '';
    const cands = allDecls().filter((x) => x.name === name && (x.kind === 'method' || x.kind === 'constructor'));
    const target = prev === '.' ? cands.find((x) => x.kind === 'method') : (cands.find((x) => x.uri === d.uri) ?? cands[0]);
    if (!target) continue;
    const key = posKey(target.uri, target.line, target.col);
    const g = groups.get(key) ?? { to: target, ranges: [] };
    g.ranges.push(rangeOf(st, at, at + name.length));
    groups.set(key, g);
  }
  return Array.from(groups.values(), (g) => ({ to: hItem(g.to), fromRanges: g.ranges }));
});

const typeByName = (name: string): Decl[] => allDecls().filter((x) => x.name === name && TYPE_KINDS.has(x.kind));
conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/prepareTypeHierarchy', (p) => {
  const d = need(p.textDocument.uri);
  const w = wordIn(d, p.position);
  if (!w) return null;
  const target = declsFor(w.word, w.prev, d.uri).find((x) => TYPE_KINDS.has(x.kind));
  return target ? [hItem(target)] : null;
});
conn.onRequest<{ item: HItem }, unknown>('typeHierarchy/supertypes', (p) => {
  const decl = declAt(p.item.uri, p.item.selectionRange.start.line);
  if (!decl) return [];
  return baseTypeNames(decl.header, decl.name).flatMap((n) => typeByName(n)).map(hItem);
});
conn.onRequest<{ item: HItem }, unknown>('typeHierarchy/subtypes', (p) =>
  allDecls().filter((x) => TYPE_KINDS.has(x.kind) && baseTypeNames(x.header, x.name).includes(p.item.name)).map(hItem),
);

const LENS_KINDS: ReadonlySet<DeclKind> = new Set(['class', 'struct', 'interface', 'enum', 'record', 'method', 'property']);
conn.onRequest<{ textDocument: { uri: string } }, unknown>('textDocument/codeLens', (p) =>
  declsOf(need(p.textDocument.uri)).filter((x) => LENS_KINDS.has(x.kind)).map((x) => ({ range: nameRange(x), data: { uri: x.uri, name: x.name, line: x.line, col: x.col } })),
);
conn.onRequest<{ range: Rng; data: { uri: string; name: string; line: number; col: number } }, unknown>('codeLens/resolve', (lens) => {
  const n = findRefs(lens.data.name).filter((r) => !(r.uri === lens.data.uri && r.range.start.line === lens.data.line && r.range.start.character === lens.data.col)).length;
  return { ...lens, command: { title: `${n} reference${n === 1 ? '' : 's'}`, command: 'editor.action.showReferences', arguments: [lens.data.uri, { line: lens.data.line, character: lens.data.col }, []] } };
});

conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/documentHighlight', (p) => {
  const d = need(p.textDocument.uri);
  const w = wordIn(d, p.position);
  return w ? findRefs(w.word).filter((r) => r.uri === d.uri).map((r) => ({ range: r.range, kind: 1 })) : null;
});

// ---------- rename ----------
conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/prepareRename', (p) => {
  const d = need(p.textDocument.uri);
  const w = wordIn(d, p.position);
  if (!w || /^(if|else|for|foreach|while|return|new|var|int|string|bool|class|public|private|static|void|using|namespace)$/.test(w.word)) return null;
  return { range: rangeOf(lineStarts(d.text), w.start, w.end), placeholder: w.word };
});
conn.onRequest<{ textDocument: { uri: string }; position: Pos; newName: string }, unknown>('textDocument/rename', (p) => {
  const d = need(p.textDocument.uri);
  const w = wordIn(d, p.position);
  if (!w) return null;
  if (!new RegExp(`^${IDENT}$`, 'u').test(p.newName)) throw new RpcError(ErrorCodes.InvalidParams, `'${p.newName}' is not a valid identifier`);
  const byDoc = new Map<string, { doc: Doc; edits: { range: Rng; newText: string }[] }>();
  for (const r of findRefs(w.word)) {
    const e = byDoc.get(r.uri) ?? { doc: r.doc, edits: [] };
    e.edits.push({ range: r.range, newText: p.newName });
    byDoc.set(r.uri, e);
  }
  const documentChanges: unknown[] = Array.from(byDoc.values(), (e) => ({ textDocument: { uri: e.doc.uri, version: e.doc.open ? e.doc.version : null }, edits: e.edits }));
  const typeDecl = allDecls().find((x) => x.name === w.word && TYPE_KINDS.has(x.kind) && decodeURIComponent(x.uri).replace(/\.cs$/, '').endsWith(`/${w.word}`));
  if (typeDecl) documentChanges.push({ kind: 'rename', oldUri: typeDecl.uri, newUri: typeDecl.uri.replace(new RegExp(`${encodeURIComponent(w.word).replace(/%/g, '%')}\\.cs$`), `${encodeURIComponent(p.newName)}.cs`) });
  return { documentChanges };
});

// ---------- hover / signature ----------
const BCL_DOC: Record<string, string> = { Console: 'class System.Console\n\nRepresents the standard input, output, and error streams.', Math: 'static class System.Math', List: 'class System.Collections.Generic.List<T>', Task: 'class System.Threading.Tasks.Task', String: 'class System.String' };
conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/hover', (p) => {
  const d = need(p.textDocument.uri);
  const w = wordIn(d, p.position);
  if (!w) return null;
  const decl = declsFor(w.word, w.prev, d.uri)[0];
  const range = rangeOf(lineStarts(d.text), w.start, w.end);
  if (decl) {
    const kindLabel = decl.kind === 'enumMember' ? 'enum member' : decl.kind;
    return { range, contents: { kind: 'markdown', value: `\`\`\`csharp\n(${kindLabel}) ${decl.detail}\n\`\`\`${decl.doc ? `\n\n${decl.doc}` : ''}${decl.container ? `\n\n*in* \`${decl.container}\`` : ''}${FOOT}` } };
  }
  return BCL_DOC[w.word] ? { range, contents: { kind: 'markdown', value: `\`\`\`csharp\n${BCL_DOC[w.word].split('\n')[0]}\n\`\`\`${BCL_DOC[w.word].slice(BCL_DOC[w.word].indexOf('\n'))}${FOOT}` } } : null;
});
conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/signatureHelp', (p) => {
  const d = need(p.textDocument.uri);
  const off = offsetAt(d.text, lineStarts(d.text), p.position);
  const { masked } = lex(d.text);
  let depth = 0;
  let commas = 0;
  for (let i = off - 1; i >= 0; i--) {
    const c = masked[i];
    if (c === ')' || c === ']') depth++;
    else if (c === '(' || c === '[') {
      if (depth === 0) {
        const nm = /([\p{L}\p{N}_\u200c]+)\s*$/u.exec(masked.slice(Math.max(0, i - 80), i))?.[1];
        const ms = nm ? allDecls().filter((x) => (x.kind === 'method' || x.kind === 'constructor') && x.name === nm) : [];
        if (!ms.length) return null;
        return {
          activeSignature: 0, activeParameter: commas,
          signatures: ms.map((m) => ({ label: `${m.returnType ? `${m.returnType} ` : ''}${m.name}(${m.params.map((x) => `${x.type} ${x.name}`).join(', ')})`, documentation: { kind: 'markdown', value: `${m.doc ?? ''}${FOOT}` }, parameters: m.params.map((x) => ({ label: `${x.type} ${x.name}` })) })),
        };
      }
      depth--;
    } else if (c === ',' && depth === 0) commas++;
    else if ((c === ';' || c === '{' || c === '}') && depth === 0) return null;
  }
  return null;
});

// ---------- completion ----------
const KEYWORDS = ['if', 'else', 'for', 'foreach', 'while', 'return', 'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'new', 'var', 'using', 'namespace', 'class', 'struct', 'interface', 'enum', 'record', 'public', 'private', 'protected', 'internal', 'static', 'readonly', 'async', 'await', 'void', 'int', 'string', 'bool', 'double', 'null', 'true', 'false', 'this'];
type Member = [string, string, number];
const M_ = (kind: number, detail: string, ...names: string[]): Member[] => names.map((n) => [n, detail, kind]);
const BCL_TYPES: Record<string, { ns: string; members: Member[] }> = {
  Console: { ns: 'System', members: [...M_(2, 'static void', 'WriteLine', 'Write', 'ReadLine', 'Clear', 'ReadKey'), ...M_(10, 'static', 'ForegroundColor', 'OutputEncoding')] },
  Math: { ns: 'System', members: [...M_(2, 'static double', 'Max', 'Min', 'Abs', 'Sqrt', 'Round', 'Floor', 'Ceiling', 'Pow'), ...M_(21, 'const double', 'PI')] },
  String: { ns: 'System', members: [...M_(2, 'static string', 'Join', 'Format', 'IsNullOrEmpty', 'IsNullOrWhiteSpace', 'Concat'), ...M_(5, 'static string', 'Empty')] },
  List: { ns: 'System.Collections.Generic', members: [] },
};
const INSTANCE: Record<string, Member[]> = {
  string: [...M_(10, 'int', 'Length'), ...M_(2, 'string', 'Trim', 'ToUpper', 'ToLower', 'Split', 'Contains', 'Replace', 'Substring', 'StartsWith', 'EndsWith', 'IndexOf', 'PadLeft')],
  List: [...M_(10, 'int', 'Count'), ...M_(2, 'void', 'Add', 'Remove', 'Clear', 'Contains', 'Insert', 'Sort', 'AddRange', 'IndexOf')],
  Dictionary: [...M_(10, 'int', 'Count', 'Keys', 'Values'), ...M_(2, 'void', 'Add', 'ContainsKey', 'TryGetValue', 'Remove', 'Clear')],
};
const LINQ: Member[] = M_(2, 'LINQ extension', 'Select', 'Where', 'OrderBy', 'ToList', 'ToArray', 'Sum', 'Any', 'First', 'FirstOrDefault', 'Count', 'Max', 'Min', 'Distinct', 'GroupBy');
const usingEdit = (d: Doc, ns: string): unknown[] => {
  if (new RegExp(`^\\s*using\\s+${escapeRe(ns)}\\s*;`, 'm').test(d.text)) return [];
  const lines = splitLines(d.text);
  let last = -1;
  lines.forEach((l, i) => /^\s*using\s+[\w.]+\s*;/.test(l) && (last = i));
  return [{ range: { start: { line: last + 1, character: 0 }, end: { line: last + 1, character: 0 } }, newText: `using ${ns};${eolOf(d.text)}` }];
};
const receiverType = (d: Doc, recv: string): string | null => {
  if (BCL_TYPES[recv] || recv === 'string') return recv === 'string' ? 'String' : recv;
  if (allDecls().some((x) => x.name === recv && TYPE_KINDS.has(x.kind))) return recv;
  const m = new RegExp(`(?:^|[\\s(,])([\\p{L}\\p{N}_.<>,\\[\\]?]+)\\s+${escapeRe(recv)}\\s*(?:=|;|,|\\)|\\bin\\b)`, 'mu').exec(lex(d.text).masked);
  let t = m?.[1] ?? null;
  if (t === 'var' || t === null) {
    const init = new RegExp(`${escapeRe(recv)}\\s*=\\s*(new\\s+([\\p{L}\\p{N}_.]+)|"|\\[)`, 'u').exec(d.text);
    t = init ? (init[2] ?? (init[1] === '"' ? 'string' : 'int[]')) : null;
  }
  return t;
};
conn.onRequest<{ textDocument: { uri: string }; position: Pos }, unknown>('textDocument/completion', (p) => {
  const d = need(p.textDocument.uri);
  const st = lineStarts(d.text);
  const off = offsetAt(d.text, st, p.position);
  const before = d.text.slice(st[p.position.line], off);
  const items: Record<string, unknown>[] = [];
  const push = (label: string, kind: number, detail: string, extra: Record<string, unknown> = {}): void => void items.push({ label, kind, detail, sortText: `${extra.sort ?? '5'}${label}`, data: { uri: d.uri, label }, ...extra });
  const dot = /([\p{L}\p{N}_\]]+)\s*\.\s*[\p{L}\p{N}_\u200c]*$/u.exec(before);
  if (dot) {
    const t = receiverType(d, dot[1]);
    const base = t?.replace(/<.*$/, '').replace(/\[\]$/, '');
    const isStatic = !!(BCL_TYPES[dot[1]] || allDecls().some((x) => x.name === dot[1] && TYPE_KINDS.has(x.kind)));
    for (const [n, det, k] of (isStatic ? BCL_TYPES[dot[1]]?.members : INSTANCE[base ?? ''] ?? (base === 'String' ? INSTANCE.string : undefined)) ?? []) push(n, k, det);
    for (const x of allDecls()) if (base && x.container === base && x.kind !== 'constructor' && (!isStatic || x.isStatic || x.kind === 'enumMember')) push(x.name, x.kind === 'method' ? 2 : x.kind === 'property' ? 10 : x.kind === 'enumMember' ? 20 : 5, x.detail);
    if (t && (/\[\]$|^(List|IEnumerable|Dictionary|IAsyncEnumerable)/.test(t) || t === 'string' || t === 'String')) for (const [n, det, k] of LINQ) push(n, k, det, { additionalTextEdits: usingEdit(d, 'System.Linq'), sort: '7' });
    return { isIncomplete: false, items };
  }
  const w = wordAt(d.text, off) ?? { word: '' };
  const own = allDecls().find((x) => x.uri === d.uri && x.kind === 'namespace')?.name ?? /^\s*namespace\s+([\w.]+)/m.exec(d.text)?.[1];
  for (const k of KEYWORDS) push(k, 14, 'keyword', { sort: '9' });
  for (const x of allDecls()) if (TYPE_KINDS.has(x.kind)) push(x.name, x.kind === 'interface' ? 8 : x.kind === 'enum' ? 13 : x.kind === 'struct' ? 22 : 7, x.ns ? `${x.ns}.${x.name}` : x.name, { additionalTextEdits: x.ns && x.ns !== own ? usingEdit(d, x.ns) : [], sort: '3' });
  for (const [n, b] of Object.entries(BCL_TYPES)) push(n, 7, `${b.ns}.${n}`, { additionalTextEdits: usingEdit(d, b.ns), sort: '4' });
  for (const m of lex(d.text).masked.matchAll(new RegExp(`\\b(?:var|int|string|bool|double|[\\p{Lu}][\\p{L}\\p{N}_<>]*)(?:\\[\\])?\\s+(${IDENT})\\s*(?=[=;,)])`, 'gu'))) if (m[1] !== w.word) push(m[1], 6, 'local', { sort: '1' });
  push('foreach', 15, 'snippet', { insertText: 'foreach (var ${1:item} in ${2:items})\n{\n\t$0\n}', insertTextFormat: 2, sort: '6' });
  push('prop', 15, 'snippet', { insertText: 'public ${1:int} ${2:Name} { get; set; }', insertTextFormat: 2, sort: '6' });
  return { isIncomplete: false, items: items.filter((i, k) => items.findIndex((j) => j.label === i.label && j.kind === i.kind) === k) };
});
conn.onRequest<Record<string, unknown> & { label: string; data?: { uri: string } }, unknown>('completionItem/resolve', (item) => {
  const decl = allDecls().find((x) => x.name === item.label);
  return { ...item, documentation: { kind: 'markdown', value: `${decl?.doc ?? decl?.detail ?? item.detail ?? ''}${FOOT}` } };
});

// ---------- code actions ----------
const edit = (d: Doc, edits: unknown[]): unknown => ({ documentChanges: [{ textDocument: { uri: d.uri, version: d.open ? d.version : null }, edits }] });
const removeLine = (_d: Doc, line: number): unknown => ({ range: { start: { line, character: 0 }, end: { line: line + 1, character: 0 } }, newText: '' });
conn.onRequest<{ textDocument: { uri: string }; range: Rng; context: { only?: string[] } }, unknown>('textDocument/codeAction', (p) => {
  const d = need(p.textDocument.uri);
  const only = p.context.only;
  const wants = (k: string): boolean => !only || only.some((o) => k === o || k.startsWith(`${o}.`));
  const out: unknown[] = [];
  const unused = unusedUsings(d.text, allDecls());
  if (wants('quickfix')) {
    for (const u of unused.filter((x) => x.line >= p.range.start.line && x.line <= p.range.end.line)) out.push({ title: `Remove unnecessary using '${u.ns}' (demo)`, kind: 'quickfix', isPreferred: true, edit: edit(d, [removeLine(d, u.line)]) });
    const w = wordAt(d.text, offsetAt(d.text, lineStarts(d.text), p.range.start));
    const own = /^\s*namespace\s+([\w.]+)/m.exec(d.text)?.[1];
    for (const x of w ? allDecls().filter((t) => t.name === w.word && TYPE_KINDS.has(t.kind) && t.ns && t.ns !== own) : []) {
      const e = usingEdit(d, x.ns as string);
      if (e.length) out.push({ title: `using ${x.ns}; (demo)`, kind: 'quickfix', edit: edit(d, e) });
    }
  }
  if (wants('refactor')) {
    const m = declsOf(d).find((x) => x.kind === 'method' && !x.isAsync && x.line <= p.range.start.line && x.endLine >= p.range.start.line && /\bawait\b/.test(splitLines(d.text).slice(x.line, x.endLine + 1).join('\n')));
    const rt = m?.returnType;
    if (m && rt) {
      const col = m.header.search(new RegExp(`${escapeRe(rt)}\\s+${escapeRe(m.name)}`));
      const t = rt === 'void' ? 'Task' : /^Task\b/.test(rt) ? rt : `Task<${rt}>`;
      if (col >= 0) out.push({ title: 'Make method async (demo)', kind: 'refactor.rewrite', edit: edit(d, [{ range: { start: { line: m.line, character: col }, end: { line: m.line, character: col + rt.length } }, newText: `async ${t}` }]) });
    }
  }
  if (wants('source.organizeImports')) {
    const lines = splitLines(d.text);
    const all = lines.map((l, i) => ({ i, ns: /^\s*using\s+([\w.]+)\s*;/.exec(l)?.[1] })).filter((x) => x.ns);
    const keep = all.filter((x) => !unused.some((u) => u.line === x.i)).map((x) => x.ns as string).sort((a, b) => Number(!a.startsWith('System')) - Number(!b.startsWith('System')) || a.localeCompare(b));
    if (all.length) out.push({ title: 'Remove unused usings / sort (demo)', kind: 'source.organizeImports', edit: edit(d, [{ range: { start: { line: all[0].i, character: 0 }, end: { line: all[all.length - 1].i + 1, character: 0 } }, newText: keep.map((n) => `using ${n};${eolOf(d.text)}`).join('') }]) });
  }
  return out;
});

// ---------- inlay hints ----------
const LITERAL = /^(-?\d[\d_.]*[fFdDmMlLuU]*|"[^"]*"|'.'|true|false|null)$/;
conn.onRequest<{ textDocument: { uri: string }; range: Rng }, unknown>('textDocument/inlayHint', (p) => {
  const d = need(p.textDocument.uri);
  const st = lineStarts(d.text);
  const { masked } = lex(d.text);
  const methods = allDecls().filter((x) => (x.kind === 'method' || x.kind === 'constructor') && x.params.length);
  const hints: unknown[] = [];
  const from = offsetAt(d.text, st, p.range.start);
  const to = offsetAt(d.text, st, p.range.end);
  for (const m of masked.slice(0, to).matchAll(new RegExp(`(${IDENT})\\s*\\(`, 'gu'))) {
    if (m.index < from - 200) continue;
    const decl = methods.find((x) => x.name === m[1]);
    if (!decl || /\b(?:void|async|Task\S*|\w+)\s+$/.test(masked.slice(Math.max(0, m.index - 20), m.index)) && /^\s*(public|private|protected|internal|static)/.test(splitLines(masked)[positionAt(st, m.index).line])) continue;
    let depth = 0;
    let argStart = m.index + m[0].length;
    let idx = 0;
    for (let i = argStart; i < masked.length; i++) {
      const c = masked[i];
      if ('([{<'.includes(c) && c !== '<') depth++;
      else if (')]}'.includes(c) && depth > 0) depth--;
      else if ((c === ',' || c === ')') && depth === 0) {
        const raw = d.text.slice(argStart, i);
        const lead = raw.length - raw.trimStart().length;
        const param = decl.params[idx];
        const pos = positionAt(st, argStart + lead);
        if (param && LITERAL.test(raw.trim()) && pos.line >= p.range.start.line && pos.line <= p.range.end.line) hints.push({ position: pos, label: `${param.name}:`, kind: 2, paddingRight: true, tooltip: { kind: 'markdown', value: `parameter \`${param.type} ${param.name}\`${FOOT}` } });
        idx++;
        argStart = i + 1;
        if (c === ')') break;
      } else if (c === ';') break;
    }
  }
  return hints;
});
