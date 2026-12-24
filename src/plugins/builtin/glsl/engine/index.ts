// Public API of the GLSL engine front-end.
//
//   parse(text, options)    → preprocess + parse                (tokens, AST, diagnostics)
//   analyze(text, options)  → parse + bind                      (symbols, references, lookups)
//   AnalysisCache           → last result per (documentKey, version, optionsHash)
//
// Pure TypeScript: no DOM, no Monaco, no app imports (enforced by tests/enginePurity.test.ts).
import { findNodeAt } from './ast';
import type { Node, TranslationUnit } from './ast';
import { bind } from './binder';
import type { BindResult } from './binder';
import { sortDiagnostics } from './diagnostics';
import type { Diagnostic } from './diagnostics';
import { parseTokens } from './parser';
import { preprocess } from './preprocessor';
import type { PreprocessOptions, PreprocessResult } from './preprocessor';
import type { SourceMap, SourceText } from './source';
import type { GlslSymbol } from './symbols';
import type { ShaderTarget } from './targets';
import { targetKey } from './targets';

export * from './ast';
export { printAst, printProgram } from './astPrinter';
export { bind } from './binder';
export type { BindResult, SymbolIndexEntry } from './binder';
export { Codes, sortDiagnostics } from './diagnostics';
export type { Diagnostic, DiagnosticTag, RelatedInformation, Severity } from './diagnostics';
export { KEYWORDS, keywordStatus, reservedNameKind, TYPE_NAMES } from './keywords';
export type { KeywordCategory, KeywordInfo } from './keywords';
export { lex, lexFragment } from './lexer';
export type { LexOptions, LexResult } from './lexer';
export { evaluateCondition } from './condExpr';
export { MacroExpander } from './macros';
export type { MacroDef } from './macros';
export { parseTokens } from './parser';
export { preprocess } from './preprocessor';
export type * from './preprocessorTypes';
export { SourceMap, SourceText } from './source';
export type { ExpansionOrigin, Position, ResolvedLocation, SourceFile, TextRange } from './source';
export { hasGlslExtension, inferStage, isAmbiguousExtension, looksLikeGlsl, sniffStage, stageFromFileName, stageFromMarker, stageFromName } from './stage';
export type { Access, FunctionOverload, GlslSymbol, Reference, Scope, ScopeKind, SymbolKind } from './symbols';
export { checkVersionDirective, cloneTarget, defaultTarget, isExtensionAvailable, isKnownExtension, isLegacy, listFeatures, listKnownExtensions, supports, targetKey } from './targets';
export type { ExtensionBehavior, GlslFeature, ShaderApi, ShaderProfile, ShaderStage, ShaderTarget, SpirvVersion } from './targets';
export { printTokens, splitTrivia, Token } from './tokens';
export type { TokenKind, Trivia } from './tokens';

export interface ParseOutcome {
  pre: PreprocessResult;
  ast: TranslationUnit;
  /** Preprocessor + parser diagnostics of every file, sorted by file and position. */
  diagnostics: Diagnostic[];
  target: ShaderTarget;
  source: SourceText;
  sourceMap: SourceMap;
}

export interface AnalysisResult extends ParseOutcome {
  documentKey: string;
  version: number;
  bind: BindResult;
  /** Parser + preprocessor + binder diagnostics (Agent 07 adds semantic ones on top). */
  diagnostics: Diagnostic[];
  findNodeAt(offset: number, fileId?: number): Node | null;
  findSymbolAt(offset: number, fileId?: number): GlslSymbol | null;
  findSymbolsAt(offset: number, fileId?: number): GlslSymbol[];
}

export interface AnalyzeOptions extends PreprocessOptions {
  /** Document version for the cache (monotonic per document). */
  version?: number;
  /** Bump when an included file changed (the resolver itself cannot be hashed). */
  includeRevision?: number | string;
}

export function parse(text: string, options: PreprocessOptions = {}): ParseOutcome {
  const pre = preprocess(text, options);
  const parsed = parseTokens(pre.tokens);
  return {
    pre,
    ast: parsed.ast,
    diagnostics: sortDiagnostics([...pre.diagnostics, ...parsed.diagnostics]),
    target: pre.target,
    source: pre.source,
    sourceMap: pre.sourceMap,
  };
}

export function analyze(text: string, options: AnalyzeOptions = {}): AnalysisResult {
  const outcome = parse(text, options);
  const bound = bind(outcome.ast, outcome.pre);
  const ast = outcome.ast;
  return {
    ...outcome,
    documentKey: options.documentKey ?? 'main',
    version: options.version ?? 0,
    bind: bound,
    diagnostics: sortDiagnostics([...outcome.diagnostics, ...bound.diagnostics]),
    findNodeAt: (offset, fileId = 0) => findNodeAt(ast, offset, fileId),
    findSymbolAt: (offset, fileId = 0) => bound.findSymbolAt(offset, fileId),
    findSymbolsAt: (offset, fileId = 0) => bound.findSymbolsAt(offset, fileId),
  };
}

/** Stable hash input of everything in the options that changes the result (functions are excluded). */
export function optionsHash(options: AnalyzeOptions): string {
  const target = options.target;
  const extensions = target?.extensions ? [...(target.extensions instanceof Map ? target.extensions.entries() : Object.entries(target.extensions))].sort(([a], [b]) => (a < b ? -1 : 1)) : [];
  return JSON.stringify([
    target?.api ?? null,
    target?.version ?? null,
    target?.profile ?? null,
    target?.stage ?? null,
    target?.spirvVersion ?? null,
    target?.spirvOpenGL ?? null,
    extensions,
    options.predefined ? Object.entries(options.predefined).sort(([a], [b]) => (a < b ? -1 : 1)) : null,
    options.warnUndefinedInConditions ?? false,
    options.maxIncludeDepth ?? 32,
    options.includePaths ?? null,
    options.includeRevision ?? 0,
    options.resolver ? 1 : 0,
  ]);
}

/** Keeps the latest analysis per document; identical (version, options) returns the same object instantly. */
export class AnalysisCache {
  private readonly entries = new Map<string, { version: number; hash: string; text: string; result: AnalysisResult }>();
  hits = 0;
  misses = 0;

  constructor(private readonly maxDocuments = 32) {}

  analyze(documentKey: string, version: number, text: string, options: AnalyzeOptions = {}): AnalysisResult {
    const hash = optionsHash(options);
    const cached = this.entries.get(documentKey);
    if (cached && cached.version === version && cached.hash === hash && cached.text === text) {
      this.hits++;
      this.entries.delete(documentKey);
      this.entries.set(documentKey, cached);
      return cached.result;
    }
    this.misses++;
    const result = analyze(text, { ...options, documentKey, version });
    this.entries.delete(documentKey);
    this.entries.set(documentKey, { version, hash, text, result });
    while (this.entries.size > this.maxDocuments) {
      const oldest = this.entries.keys().next().value as string;
      this.entries.delete(oldest);
    }
    return result;
  }

  invalidate(documentKey: string): void {
    this.entries.delete(documentKey);
  }

  clear(): void {
    this.entries.clear();
  }
}

export { targetKey as shaderTargetKey };
