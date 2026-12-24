// Diagnostics produced by the engine front-end. Codes: GLSL1xxx = lexer/preprocessor/parser, GLSL2xxx = binder.
// Semantic codes (GLSL2020 and up) are described in checker/catalog.ts.
import type { TextRange } from './source';

export type Severity = 'error' | 'warning' | 'information' | 'hint';
export type DiagnosticTag = 'unnecessary' | 'deprecated';

export interface RelatedInformation {
  readonly fileId: number;
  readonly range: TextRange;
  readonly message: string;
}

export interface Diagnostic {
  readonly code: string;
  readonly severity: Severity;
  readonly message: string;
  readonly range: TextRange;
  /** File the range belongs to (0 = the document itself; > 0 = an included file). */
  readonly fileId: number;
  readonly tags?: readonly DiagnosticTag[];
  readonly related?: readonly RelatedInformation[];
  /** Machine readable details used by quick fixes. */
  readonly data?: Readonly<Record<string, string | number>>;
}

export const Codes = {
  // lexer
  UnexpectedCharacter: 'GLSL1001',
  UnterminatedComment: 'GLSL1002',
  MalformedNumber: 'GLSL1005',
  IntegerTooLarge: 'GLSL1006',
  LiteralSuffixNeedsExtension: 'GLSL1007',
  ReservedWord: 'GLSL1008',
  // parser
  ExpectedToken: 'GLSL1003',
  UnexpectedToken: 'GLSL1004',
  UnbalancedClosingBrace: 'GLSL1010',
  ParserFuelExhausted: 'GLSL1011',
  // preprocessor
  NoVersion: 'GLSL1100',
  VersionNotFirst: 'GLSL1101',
  DuplicateVersion: 'GLSL1102',
  InvalidVersion: 'GLSL1103',
  InvalidProfile: 'GLSL1104',
  UnknownDirective: 'GLSL1105',
  ErrorDirective: 'GLSL1106',
  UnterminatedConditional: 'GLSL1107',
  UnmatchedConditional: 'GLSL1108',
  ElseAfterElse: 'GLSL1109',
  MacroRedefinition: 'GLSL1110',
  MacroArgumentCount: 'GLSL1111',
  InvalidDefine: 'GLSL1112',
  InvalidCondition: 'GLSL1113',
  UnresolvedInclude: 'GLSL1114',
  IncludeCycle: 'GLSL1115',
  IncludeDepth: 'GLSL1116',
  InvalidExtension: 'GLSL1117',
  InvalidLine: 'GLSL1119',
  ReservedMacroName: 'GLSL1120',
  UnterminatedMacroCall: 'GLSL1121',
  DivisionByZero: 'GLSL1122',
  InvalidPaste: 'GLSL1123',
  UndefinedInCondition: 'GLSL1124',
  IncludeNeedsExtension: 'GLSL1125',
  MacroDepth: 'GLSL1126',
  InvalidPragma: 'GLSL1127',
  // binder
  Redeclaration: 'GLSL2001',
  FunctionRedefinition: 'GLSL2003',
  UnusedSymbol: 'GLSL2004',
  WrittenNeverRead: 'GLSL2006',
  ReservedGlName: 'GLSL2010',
  ReservedDoubleUnderscore: 'GLSL2011',
} as const;

export type DiagnosticCode = (typeof Codes)[keyof typeof Codes];

/** Collects diagnostics; the engine never throws, it reports. */
export const MAX_DIAGNOSTICS_PER_PASS = 2000;

export class DiagnosticBag {
  readonly items: Diagnostic[] = [];

  add(code: string, severity: Severity, message: string, fileId: number, range: TextRange, extra?: Partial<Diagnostic>): void {
    // A broken generated file can produce one finding per token; more than this is noise the editor has to render.
    if (this.items.length >= MAX_DIAGNOSTICS_PER_PASS) return;
    this.items.push({ code, severity, message, fileId, range, ...extra });
  }

  error(code: string, message: string, fileId: number, range: TextRange): void {
    this.add(code, 'error', message, fileId, range);
  }

  warning(code: string, message: string, fileId: number, range: TextRange): void {
    this.add(code, 'warning', message, fileId, range);
  }
}

export function sortDiagnostics(items: readonly Diagnostic[]): Diagnostic[] {
  return [...items].sort((a, b) => a.fileId - b.fileId || a.range.start - b.range.start || a.code.localeCompare(b.code));
}
