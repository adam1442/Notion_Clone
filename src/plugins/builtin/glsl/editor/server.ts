// The worker side of the GLSL plugin: document store, analysis cache and every language feature, converted to
// Monaco-shaped data. It has no DOM and no Monaco, so tests drive it directly with plain messages.
import { reflectShader } from '../engine/service/reflect';
import { SEMANTIC_LEGEND } from '@/features/editor/monaco/semanticLegend';
import {
  analyzeProgram, analyzeSemantics, codeActions, colorPresentations, colors, completionsAt, convertToModern,
  declarationAt, definitionAt, documentHighlights, documentSymbols, explain, foldingRanges, formatEdits, formatOnType,
  formatRange, hoverAt, inactiveRanges, inlayHints, portFromEs, portToEs, portToVulkan, prepareRename, referencesAt,
  renameAt, renumberLocations, selectionRanges, semanticTokens, signatureAt, sortUniforms, typeDefinitionAt,
  workspaceSymbols,
} from '../engine/service';
import type { CompletionOptions, SemanticModel, TextEdit } from '../engine/service';
import { SourceText } from '../engine/source';
import { inferApi } from './targets';
import { remapTokens } from './tokens';
import type { ContentChange, FromServer, IPosition, IRange, IncludeAnswer, MarkerDto, ServerSettings, TargetChoice, ToServer, WantedInclude } from './protocol';

interface Doc {
  uri: string;
  path: string;
  version: number;
  text: string;
  source: SourceText;
  target: TargetChoice;
  /** Bumped when the target, settings or an included file changes. */
  revision: number;
  cache?: { version: number; revision: number; model: SemanticModel };
  timer?: ReturnType<typeof setTimeout>;
}

export const DEFAULT_SERVER_SETTINGS: ServerSettings = {
  diagnostics: true,
  delayMs: 200,
  severity: {},
  includePaths: [],
  maxFileSizeKB: 1500,
  snippets: true,
  autoParen: true,
  showDeprecated: true,
  powerSave: false,
};

const SEVERITY = { error: 8, warning: 4, information: 2, hint: 1 } as const;

export function rangeOf(source: SourceText, start: number, end: number): IRange {
  const a = source.positionAt(start);
  const b = source.positionAt(end);
  return { startLineNumber: a.line + 1, startColumn: a.column + 1, endLineNumber: b.line + 1, endColumn: b.column + 1 };
}

const offsetOf = (source: SourceText, p: IPosition): number => source.offsetAt(p.lineNumber - 1, p.column - 1);

/** Applies changes in the order given; the client sends them sorted by offset, descending. */
export function applyChanges(text: string, changes: readonly ContentChange[]): string {
  let out = text;
  for (const c of changes) out = out.slice(0, c.offset) + c.text + out.slice(c.offset + c.length);
  return out;
}

export interface ServerOptions {
  post(message: FromServer, transfer?: ArrayBufferLike[]): void;
}

export class GlslServer {
  private readonly docs = new Map<string, Doc>();
  private settings = DEFAULT_SERVER_SETTINGS;
  private activeUri = '';
  private readonly queue: Extract<ToServer, { type: 'request' }>[] = [];
  private pumping = false;
  /** `requester|kind|path` → answer (null text = known to be missing). */
  private readonly includes = new Map<string, IncludeAnswer>();
  private readonly asked = new Set<string>();
  private wanted: WantedInclude[] = [];

  constructor(private readonly options: ServerOptions) {}

  handle(message: ToServer): void {
    switch (message.type) {
      case 'config':
        this.settings = message.settings;
        // Include paths or Workspace Trust may have changed: ask for every include again.
        this.includes.clear();
        this.asked.clear();
        this.invalidateAll();
        break;
      case 'open': {
        const doc: Doc = { uri: message.uri, path: message.path, version: message.version, text: message.text, source: new SourceText(message.text), target: message.target, revision: 0 };
        this.docs.set(doc.uri, doc);
        this.schedule(doc);
        break;
      }
      case 'change': {
        const doc = this.docs.get(message.uri);
        if (!doc) break;
        doc.text = applyChanges(doc.text, message.changes);
        doc.source = new SourceText(doc.text);
        doc.version = message.version;
        this.schedule(doc);
        this.dependentsOf(doc.path).forEach((d) => this.touch(d));
        break;
      }
      case 'retarget': {
        const doc = this.docs.get(message.uri);
        if (!doc) break;
        doc.target = message.target;
        this.touch(doc);
        break;
      }
      case 'close': {
        const doc = this.docs.get(message.uri);
        if (doc?.timer) clearTimeout(doc.timer);
        this.docs.delete(message.uri);
        break;
      }
      case 'active':
        this.activeUri = message.uri;
        break;
      case 'includes':
        for (const answer of message.answers) {
          this.includes.set(answer.key, answer);
          this.asked.delete(answer.key);
        }
        this.invalidateAll();
        break;
      case 'filesChanged': {
        const changed = new Set(message.paths.map((p) => p.toLowerCase()));
        let dropped = false;
        for (const [key, answer] of this.includes) {
          // A missing include may have been created, so unresolved answers are always retried.
          if (answer.path === null || changed.has(answer.path.toLowerCase())) {
            this.includes.delete(key);
            dropped = true;
          }
        }
        if (dropped) this.invalidateAll();
        break;
      }
      case 'request':
        this.queue.push(message);
        this.pump();
        break;
      case 'cancel': {
        const i = this.queue.findIndex((r) => r.id === message.id);
        if (i >= 0) this.queue.splice(i, 1);
        break;
      }
    }
  }

  dispose(): void {
    for (const doc of this.docs.values()) if (doc.timer) clearTimeout(doc.timer);
    this.docs.clear();
    this.queue.length = 0;
  }

  /* ---------------------------------------------------------------------------------------------- analysis */

  private dependentsOf(path: string): Doc[] {
    const lower = path.toLowerCase();
    return [...this.docs.values()].filter((d) => d.path.toLowerCase() !== lower && d.cache?.model.analysis.sourceMap.files.some((f) => f.key.toLowerCase() === lower));
  }

  private touch(doc: Doc): void {
    doc.revision++;
    this.schedule(doc);
  }

  private invalidateAll(): void {
    for (const doc of this.docs.values()) this.touch(doc);
  }

  tooLarge(text: string): boolean {
    return text.length > this.settings.maxFileSizeKB * 1024;
  }

  private schedule(doc: Doc): void {
    if (doc.timer) clearTimeout(doc.timer);
    const { delayMs, powerSave } = this.settings;
    // Adaptive: large files and power-save mode wait longer; background documents wait behind the active one.
    let delay = delayMs + Math.min(400, Math.floor(doc.text.length / 1000));
    if (powerSave) delay *= 3;
    if (this.activeUri && doc.uri !== this.activeUri) delay += 300;
    doc.timer = setTimeout(() => this.publish(doc), delay);
  }

  private resolve = (requester: string, path: string, kind: 'quote' | 'angle'): { id: string; text: string } | null => {
    const key = `${requester}|${kind}|${path}`;
    const answer = this.includes.get(key);
    if (!answer) {
      if (!this.asked.has(key)) {
        this.asked.add(key);
        this.wanted.push({ key, requester, path, kind });
      }
      return null;
    }
    if (answer.path === null || answer.text === null) return null;
    const open = [...this.docs.values()].find((d) => d.path.toLowerCase() === answer.path!.toLowerCase());
    return { id: answer.path, text: open?.text ?? answer.text };
  };

  private analyse(path: string, text: string, target: TargetChoice): SemanticModel {
    const model = analyzeSemantics(text, { documentKey: path, target: inferApi(text, target), resolver: this.resolve, severity: this.settings.severity });
    if (this.wanted.length) {
      this.options.post({ v: 1, type: 'needIncludes', wanted: this.wanted });
      this.wanted = [];
    }
    return model;
  }

  private model(doc: Doc): SemanticModel {
    if (doc.cache && doc.cache.version === doc.version && doc.cache.revision === doc.revision) return doc.cache.model;
    const model = this.analyse(doc.path, doc.text, doc.target);
    doc.cache = { version: doc.version, revision: doc.revision, model };
    return model;
  }

  private publish(doc: Doc): void {
    doc.timer = undefined;
    if (this.tooLarge(doc.text)) {
      this.options.post({ v: 1, type: 'diagnostics', uri: doc.uri, version: doc.version, markers: [], inactive: [], target: 'large' });
      return;
    }
    try {
      const model = this.model(doc);
      const t = model.analysis.target;
      this.options.post({
        v: 1,
        type: 'diagnostics',
        uri: doc.uri,
        version: doc.version,
        markers: this.settings.diagnostics ? this.markers(doc, model) : [],
        inactive: inactiveRanges(model).map((r) => rangeOf(doc.source, r.start, r.end)),
        target: `${t.api}:${t.version}:${t.profile}:${t.stage}`,
      });
    } catch (error) {
      console.error('[glsl] analysis failed', error);
      this.options.post({ v: 1, type: 'diagnostics', uri: doc.uri, version: doc.version, markers: [], inactive: [], target: 'unknown:460:core:unknown' });
    }
  }

  private sourceOf(doc: Doc, model: SemanticModel, fileId: number): { path: string; source: SourceText } {
    const file = fileId === 0 ? null : model.analysis.sourceMap.files[fileId];
    return file ? { path: file.key, source: file.source } : { path: doc.path, source: doc.source };
  }

  markers(doc: Doc, model: SemanticModel): MarkerDto[] {
    return model.diagnostics.map((d) => {
      let message = d.message;
      let range = rangeOf(doc.source, d.range.start, d.range.end);
      if (d.fileId !== 0) {
        // Shown on the `#include` line of this document that pulled the file in.
        let file = model.analysis.sourceMap.files[d.fileId];
        let edge = file.includedFrom;
        while (edge && edge.fileId !== 0) edge = model.analysis.sourceMap.files[edge.fileId].includedFrom;
        const at = file.source.positionAt(d.range.start);
        message = `${file.key.slice(file.key.lastIndexOf('/') + 1)}:${at.line + 1}: ${message}`;
        range = edge ? rangeOf(doc.source, edge.range.start, edge.range.end) : rangeOf(doc.source, 0, 0);
      }
      return {
        ...range,
        code: d.code,
        message,
        severity: SEVERITY[d.severity],
        tags: (d.tags ?? []).map((t) => (t === 'unnecessary' ? 1 : 2)),
        related: (d.related ?? []).map((r) => {
          const file = this.sourceOf(doc, model, r.fileId);
          return { ...rangeOf(file.source, r.range.start, r.range.end), path: file.path, message: r.message };
        }),
      };
    });
  }

  /* ---------------------------------------------------------------------------------------------- requests */

  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    // One request per macrotask, so that a `cancel` posted meanwhile can still drop queued work.
    setTimeout(() => {
      this.pumping = false;
      const request = this.queue.shift();
      if (request) this.answer(request);
      if (this.queue.length) this.pump();
    }, 0);
  }

  private answer(request: Extract<ToServer, { type: 'request' }>): void {
    const { id, method, uri, version } = request;
    const doc = this.docs.get(uri);
    if (uri && (!doc || doc.version !== version)) {
      this.options.post({ v: 1, type: 'response', id, result: null, stale: true });
      return;
    }
    try {
      const result = this.run(method, doc, (request.params ?? {}) as Params);
      const transfer = result && typeof result === 'object' && 'data' in result && result.data instanceof Uint32Array ? [result.data.buffer] : undefined;
      this.options.post({ v: 1, type: 'response', id, result }, transfer);
    } catch (error) {
      this.options.post({ v: 1, type: 'response', id, result: null, error: error instanceof Error ? error.message : String(error) });
    }
  }

  private run(method: string, doc: Doc | undefined, p: Params): unknown {
    if (method === 'explain') return explain(String(p.code));
    if (method === 'workspaceSymbols') {
      const models = [...this.docs.values()].filter((d) => !this.tooLarge(d.text)).map((d) => this.model(d));
      return workspaceSymbols(models, String(p.query)).map((s) => {
        const doc2 = [...this.docs.values()].find((d) => d.path === s.location.file);
        const source = doc2?.source ?? models.flatMap((m) => m.analysis.sourceMap.files).find((f) => f.key === s.location.file)?.source;
        return { name: s.name, kind: s.kind, container: s.container, path: s.location.file, range: source ? rangeOf(source, s.location.start, s.location.end) : null };
      });
    }
    if (!doc) return null;
    const { source } = doc;
    const range = (start: number, end: number): IRange => rangeOf(source, start, end);
    const edits = (list: readonly TextEdit[]) => list.map((e) => ({ range: range(e.start, e.end), text: e.text }));

    // Formatting only needs tokens, so it also works on files that are too large to analyse.
    const offsets = (r: IRange) => ({ start: offsetOf(source, { lineNumber: r.startLineNumber, column: r.startColumn }), end: offsetOf(source, { lineNumber: r.endLineNumber, column: r.endColumn }) });
    if (method === 'format') return edits(formatEdits(doc.text, p.options));
    if (method === 'formatRange') return edits(formatRange(doc.text, offsets(p.range!), p.options));
    if (method === 'formatOnType') return edits(formatOnType(doc.text, offsetOf(source, p.position!), String(p.ch), p.options));
    if (this.tooLarge(doc.text)) return null;

    const model = this.model(doc);
    const offset = p.position ? offsetOf(source, p.position) : 0;
    const locate = (l: { file: string; start: number; end: number }) => {
      const file = model.analysis.sourceMap.files.find((f) => f.key === l.file);
      const own = l.file === doc.path;
      return { path: l.file, range: rangeOf(own || !file ? source : file.source, l.start, l.end) };
    };

    switch (method) {
      case 'completion': {
        const options: CompletionOptions = { listIncludes: () => (p.includeFiles ?? []) };
        const result = completionsAt(model, offset, options);
        return {
          range: range(result.replaceStart, result.replaceEnd),
          items: result.items
            .filter((i) => (this.settings.snippets || i.kind !== 'snippet') && (this.settings.showDeprecated || !i.deprecated))
            .map((i) => {
              // Without auto-parentheses a `name($0)` snippet inserts just the name.
              const bare = !this.settings.autoParen && i.kind === 'function' && i.insertText.includes('(');
              return { ...i, insertText: bare ? i.label : i.insertText, isSnippet: bare ? false : i.isSnippet };
            }),
        };
      }
      case 'hover': {
        const hover = hoverAt(model, offset);
        return hover ? { range: range(hover.range.start, hover.range.end), contents: hover.contents } : null;
      }
      case 'signature':
        return signatureAt(model, offset);
      case 'definition':
      case 'declaration':
      case 'typeDefinition': {
        const find = method === 'definition' ? definitionAt : method === 'declaration' ? declarationAt : typeDefinitionAt;
        const location = find(model, offset);
        return location ? locate(location) : this.includeAt(doc, offset);
      }
      case 'references':
        return referencesAt(model, offset, p.includeDeclaration !== false).map(locate);
      case 'highlights':
        return documentHighlights(model, offset).map((h) => ({ range: range(h.start, h.end), write: h.kind === 'write' }));
      case 'prepareRename': {
        const r = prepareRename(model, offset);
        return r.ok ? { range: range(r.range.start, r.range.end), text: r.name } : { reason: r.reason };
      }
      case 'rename': {
        const r = renameAt(model, offset, String(p.newName));
        if (!r.ok) return { reason: r.reason };
        return { edits: Object.entries(r.edits).flatMap(([file, list]) => list.map((e) => ({ ...locate({ file, start: e.start, end: e.end }), text: e.text }))) };
      }
      case 'symbols': {
        type Sym = ReturnType<typeof documentSymbols>[number];
        const map = (s: Sym): unknown => ({ name: s.name, kind: s.kind, detail: s.detail, entry: s.entry === true, range: range(s.range.start, s.range.end), selectionRange: range(s.selectionRange.start, s.selectionRange.end), children: s.children.map(map) });
        return documentSymbols(model).map(map);
      }
      case 'folding':
        return foldingRanges(model).map((f) => ({ start: source.positionAt(f.start).line + 1, end: source.positionAt(f.end).line + 1, kind: f.kind }));
      case 'selection':
        return (p.positions ?? []).map((pos) => selectionRanges(model, offsetOf(source, pos)).map((r) => range(r.start, r.end)));
      case 'semanticTokens': {
        const within = p.range ? offsets(p.range) : undefined;
        return { data: remapTokens(semanticTokens(model, within).data, SEMANTIC_LEGEND) };
      }
      case 'inlay':
        return inlayHints(model, offsets(p.range!), p.inlay).map((h) => {
          const at = source.positionAt(h.offset);
          return { position: { lineNumber: at.line + 1, column: at.column + 1 }, label: h.label, kind: h.kind, before: h.before };
        });
      case 'colors':
        return colors(model).map((c) => ({ range: range(c.start, c.end), color: { red: c.red, green: c.green, blue: c.blue, alpha: c.alpha } }));
      case 'colorPresentations':
        return edits(colorPresentations(model, offsets(p.range!), p.color!));
      case 'codeActions':
        return codeActions(model, offsets(p.range!)).map((a) => ({ title: a.title, kind: a.kind, preferred: a.preferred === true, diagnosticCode: a.diagnosticCode, edits: edits(a.edits) }));
      case 'transform': {
        const transforms = { modern: convertToModern, vulkan: portToVulkan, toEs: portToEs, fromEs: portFromEs, renumber: renumberLocations, sortUniforms };
        const transform = transforms[p.name as keyof typeof transforms];
        return transform ? edits(transform(model)) : [];
      }
      case 'links':
        return this.includeLinks(doc);
      case 'referenceCounts':
        return documentSymbols(model)
          .filter((s) => s.kind === 'function' && !s.entry)
          .map((s) => ({ range: range(s.selectionRange.start, s.selectionRange.end), count: referencesAt(model, s.selectionRange.start, false).length }));
      case 'reflect':
        return reflectShader(model);
      case 'program': {
        const siblings = (p.files ?? []).map((f) => {
          const open = [...this.docs.values()].find((d) => d.path === f.path);
          return open ? this.model(open) : this.analyse(f.path, f.text, { api: doc.target.api, version: doc.target.version });
        });
        return analyzeProgram([model, ...siblings])
          .filter((d) => d.file === doc.path)
          .map((d): MarkerDto => ({ ...range(d.range.start, d.range.end), code: d.code, message: d.message, severity: SEVERITY[d.severity], tags: [], related: [] }));
      }
      default:
        throw new Error(`unknown method ${method}`);
    }
  }

  /** `#include` lines whose target is known: the path between quotes links to the file. */
  private includeLinks(doc: Doc): { range: IRange; path: string }[] {
    const out: { range: IRange; path: string }[] = [];
    const pattern = /^([ \t]*#[ \t]*include[ \t]*(["<]))([^">\r\n]+)[">]/gm;
    for (let m = pattern.exec(doc.text); m; m = pattern.exec(doc.text)) {
      const answer = this.includes.get(`${doc.path}|${m[2] === '"' ? 'quote' : 'angle'}|${m[3]}`);
      const start = m.index + m[1].length;
      if (answer?.path) out.push({ range: rangeOf(doc.source, start, start + m[3].length), path: answer.path });
    }
    return out;
  }

  private includeAt(doc: Doc, offset: number): { path: string; range: IRange } | null {
    const at = doc.source.positionAt(offset);
    const hit = this.includeLinks(doc).find((l) => l.range.startLineNumber === at.line + 1);
    return hit ? { path: hit.path, range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 } } : null;
  }
}

interface Params {
  position?: IPosition;
  positions?: IPosition[];
  range?: IRange;
  options?: Parameters<typeof formatEdits>[1];
  ch?: string;
  code?: string;
  query?: string;
  name?: string;
  newName?: string;
  includeDeclaration?: boolean;
  includeFiles?: string[];
  inlay?: Parameters<typeof inlayHints>[2];
  color?: Parameters<typeof colorPresentations>[2];
  files?: { path: string; text: string }[];
}
