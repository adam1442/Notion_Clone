// The GLSL preprocessor: `#version`, `#extension`, macros, conditionals, `#include`, `#pragma`, `#line`.
import { evaluateCondition } from './condExpr';
import { Codes, DiagnosticBag } from './diagnostics';
import type { Severity } from './diagnostics';
import { KEYWORDS, keywordStatus } from './keywords';
import { lex, lexFragment } from './lexer';
import { MacroExpander, macrosEquivalent } from './macros';
import type { ExpanderHost, MacroDef } from './macros';
import type {
  DirectiveInfo,
  ExtensionDirective,
  IncludeInfo,
  IncludeKind,
  InactiveRange,
  LineDirective,
  MacroUse,
  PragmaInfo,
  PreprocessOptions,
  PreprocessResult,
  TargetOptions,
  VersionInfo,
} from './preprocessorTypes';
import { SourceMap } from './source';
import type { SourceFile, TextRange } from './source';
import { stageFromName } from './stage';
import { checkVersionDirective, defaultTarget, DESKTOP_VERSIONS, ES_VERSIONS, isExtensionAvailable, isKnownExtension } from './targets';
import type { ExtensionBehavior, ShaderTarget } from './targets';
import { Token } from './tokens';

export type * from './preprocessorTypes';

interface Frame {
  file: SourceFile;
  tokens: Token[];
  position: number;
}

interface Conditional {
  parentActive: boolean;
  taken: boolean;
  active: boolean;
  sawElse: boolean;
  frameIndex: number;
  fileId: number;
  directive: Token;
  /** Start of the currently skipped region (own condition false, parent active), if any. */
  skipStart: number | null;
}

const BEHAVIORS: ReadonlySet<string> = new Set(['require', 'enable', 'warn', 'disable']);
const INT64_EXTENSIONS = ['GL_ARB_gpu_shader_int64', 'GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_int64', 'GL_NV_gpu_shader5', 'GL_AMD_gpu_shader_int64'];
const HALF_EXTENSIONS = ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_float16', 'GL_AMD_gpu_shader_half_float', 'GL_NV_gpu_shader5'];
const DOUBLE_LITERAL_EXTENSIONS = ['GL_ARB_gpu_shader_fp64', 'GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_float64', 'GL_NV_gpu_shader5'];

function range(token: Token): TextRange {
  return { start: token.start, end: token.end };
}

function intToken(value: number, at: Token): Token {
  const token = new Token('int', String(value), at.start, at.end, at.fileId, at.leading, at.leadingStart);
  token.value = value;
  return token;
}

function normalizeExtensions(input: TargetOptions['extensions']): Map<string, ExtensionBehavior> {
  const result = new Map<string, ExtensionBehavior>();
  if (!input) {
    return result;
  }
  const entries = input instanceof Map ? [...input.entries()] : Object.entries(input);
  for (const [name, behavior] of entries) {
    result.set(name, behavior);
  }
  return result;
}

class Preprocessor {
  private readonly sourceMap = new SourceMap();
  private readonly bag = new DiagnosticBag();
  private readonly target: ShaderTarget;
  private readonly macros = new Map<string, MacroDef>();
  private readonly macroDefinitions: MacroDef[] = [];
  private readonly extensionMacros = new Map<string, MacroDef>();
  private readonly macroUses: MacroUse[] = [];
  private readonly directives: DirectiveInfo[] = [];
  private readonly extensionDirectives: ExtensionDirective[] = [];
  private readonly inactiveRanges: InactiveRange[] = [];
  private readonly pragmas: PragmaInfo[] = [];
  private readonly includes: IncludeInfo[] = [];
  private readonly lineDirectives: LineDirective[] = [];
  private readonly frames: Frame[] = [];
  private readonly conditionals: Conditional[] = [];
  private readonly onceKeys = new Set<string>();
  private readonly lexCache = new Map<number, Token[]>();
  private readonly version: VersionInfo = { declared: false, version: 110, profile: 'compatibility', fileId: 0, range: null };
  private seenItem = false;
  private readonly maxIncludeDepth: number;
  private readonly host: ExpanderHost;

  constructor(
    private readonly text: string,
    private readonly options: PreprocessOptions,
  ) {
    const base = defaultTarget();
    const given = options.target ?? {};
    this.target = {
      api: given.api ?? base.api,
      version: given.version ?? 110,
      profile: given.profile ?? (given.version !== undefined && given.version < 150 ? 'compatibility' : given.version === undefined ? 'compatibility' : 'core'),
      stage: given.stage ?? 'unknown',
      spirvVersion: given.spirvVersion,
      spirvOpenGL: given.spirvOpenGL,
      extensions: normalizeExtensions(given.extensions),
    };
    if (given.api === 'opengles' && given.profile === undefined) {
      this.target.profile = 'es';
    }
    this.version.version = this.target.version;
    this.version.profile = this.target.profile;
    this.maxIncludeDepth = options.maxIncludeDepth ?? 32;
    this.host = {
      pull: () => this.pull(),
      lookup: (name) => this.lookup(name),
      builtin: (token) => this.builtin(token),
      report: (code, severity, message, token) => this.bag.add(code, severity, message, token.fileId, range(token)),
      onUse: (token, definition) => {
        if (token.origin === null) {
          this.macroUses.push({ name: token.text, fileId: token.fileId, range: range(token), definition });
        }
      },
    };
  }

  run(): PreprocessResult {
    const documentKey = this.options.documentKey ?? 'main';
    const main = this.sourceMap.addFile(documentKey, this.text, null);
    const lexed = lex(main.source, { fileId: main.id, classify: 'none' });
    this.bag.items.push(...lexed.diagnostics);
    this.lexCache.set(main.id, lexed.tokens);
    this.frames.push({ file: main, tokens: lexed.tokens, position: 0 });
    this.rebuildPredefined();

    const expander = new MacroExpander(this.host);
    const out: Token[] = [];
    for (let token = expander.next(); token !== null; token = expander.next()) {
      out.push(token);
    }
    out.push(lexed.tokens[lexed.tokens.length - 1]);
    this.finish(out);
    return {
      tokens: out,
      source: main.source,
      sourceMap: this.sourceMap,
      target: this.target,
      version: this.version,
      extensions: this.target.extensions,
      extensionDirectives: this.extensionDirectives,
      inactiveRanges: this.inactiveRanges,
      directives: this.directives,
      macros: this.macros,
      macroDefinitions: this.macroDefinitions,
      macroUses: this.macroUses,
      pragmas: this.pragmas,
      includes: this.includes,
      lineDirectives: this.lineDirectives,
      diagnostics: this.bag.items,
    };
  }

  // --- token stream -------------------------------------------------------------------------------------------------

  private pull(): Token | null {
    for (;;) {
      const frameIndex = this.frames.length - 1;
      const frame = this.frames[frameIndex];
      if (frame === undefined) {
        return null;
      }
      const token = frame.tokens[frame.position];
      if (token.kind === 'eof') {
        this.closeFrame(frameIndex);
        continue;
      }
      frame.position++;
      if (token.kind === 'directive') {
        this.handleDirective(token, frame, frameIndex);
        continue;
      }
      if (!this.isActive()) {
        continue;
      }
      this.seenItem = true;
      return token;
    }
  }

  private closeFrame(frameIndex: number): void {
    const frame = this.frames[frameIndex];
    while (this.conditionals.length > 0 && this.conditionals[this.conditionals.length - 1].frameIndex === frameIndex) {
      const open = this.conditionals.pop() as Conditional;
      this.bag.error(Codes.UnterminatedConditional, `Unterminated #${open.directive.directiveName}: missing #endif`, open.fileId, range(open.directive));
      this.closeSkip(open, frame.file.source.length, frame.file.id);
    }
    this.frames.pop();
  }

  private isActive(): boolean {
    const top = this.conditionals[this.conditionals.length - 1];
    return top === undefined || top.active;
  }

  // --- macros -------------------------------------------------------------------------------------------------------

  private lookup(name: string): MacroDef | undefined {
    const defined = this.macros.get(name);
    if (defined !== undefined) {
      return defined;
    }
    if (name.startsWith('GL_')) {
      const behavior = this.target.extensions.get(name);
      if ((behavior !== undefined && behavior !== 'disable') || (behavior === undefined && isExtensionAvailable(this.target, name))) {
        let macro = this.extensionMacros.get(name);
        if (macro === undefined) {
          macro = this.makeMacro(name, '1');
          this.extensionMacros.set(name, macro);
        }
        return macro;
      }
    }
    return undefined;
  }

  private isDefined(name: string): boolean {
    return name === '__LINE__' || name === '__FILE__' || this.lookup(name) !== undefined;
  }

  private builtin(token: Token): Token | null {
    if (token.text === '__LINE__') {
      return intToken(this.reportedLine(token), token);
    }
    if (token.text === '__FILE__') {
      return intToken(token.fileId, token);
    }
    return null;
  }

  private reportedLine(token: Token): number {
    const physical = this.sourceMap.file(token.fileId).source.lineAt(token.start);
    for (let index = this.lineDirectives.length - 1; index >= 0; index--) {
      const directive = this.lineDirectives[index];
      if (directive.fileId === token.fileId && directive.directiveLine < physical) {
        return directive.line + (physical - directive.directiveLine - 1);
      }
    }
    return physical + 1;
  }

  private makeMacro(name: string, value: string | null): MacroDef {
    const body = value === null ? [] : lexFragment(value, 0).tokens;
    return { name, params: null, body, fileId: 0, nameRange: { start: 0, end: 0 }, range: { start: 0, end: 0 }, predefined: true };
  }

  private rebuildPredefined(): void {
    for (const [name, macro] of [...this.macros]) {
      if (macro.predefined) {
        this.macros.delete(name);
      }
    }
    const target = this.target;
    const set = (name: string, value: string | null): void => {
      this.macros.set(name, this.makeMacro(name, value));
    };
    set('__VERSION__', String(target.version));
    if (target.profile === 'es') {
      set('GL_ES', '1');
      if (target.stage === 'fragment' || target.stage === 'unknown') {
        set('GL_FRAGMENT_PRECISION_HIGH', '1');
      }
    }
    if (target.profile === 'core') {
      set('GL_core_profile', '1');
    }
    if (target.profile === 'compatibility' && target.version >= 150) {
      set('GL_compatibility_profile', '1');
    }
    if (target.api === 'vulkan') {
      set('VULKAN', '100');
    }
    if (target.spirvOpenGL) {
      set('GL_SPIRV', '100');
    }
    for (const [name, value] of Object.entries(this.options.predefined ?? {})) {
      set(name, value === null ? null : String(value));
    }
  }

  // --- directives ---------------------------------------------------------------------------------------------------

  private handleDirective(directive: Token, frame: Frame, frameIndex: number): void {
    const name = directive.directiveName;
    const active = this.isActive();
    this.directives.push({ name, fileId: directive.fileId, range: range(directive), active });
    switch (name) {
      case 'if':
      case 'ifdef':
      case 'ifndef':
        this.handleIf(directive, name, frameIndex);
        break;
      case 'elif':
      case 'else':
      case 'endif':
        this.handleBranch(directive, name, frameIndex, frame);
        break;
      default:
        if (active) {
          this.handleActiveDirective(directive, name, frame);
        }
    }
    if (name !== '' && active) {
      this.seenItem = true;
    }
  }

  private handleActiveDirective(directive: Token, name: string, frame: Frame): void {
    switch (name) {
      case '':
        break;
      case 'version':
        this.handleVersion(directive);
        break;
      case 'extension':
        this.handleExtension(directive);
        break;
      case 'define':
        this.handleDefine(directive);
        break;
      case 'undef':
        this.handleUndef(directive);
        break;
      case 'error': {
        const message = directive.text.slice(directive.children?.[0] ? directive.children[0].end - directive.start : 1).trim();
        this.bag.error(Codes.ErrorDirective, `#error ${message}`.trim(), directive.fileId, range(directive));
        break;
      }
      case 'pragma':
        this.handlePragma(directive, frame);
        break;
      case 'line':
        this.handleLine(directive);
        break;
      case 'include':
        this.handleInclude(directive, frame);
        break;
      default:
        this.bag.error(Codes.UnknownDirective, `Unknown preprocessor directive '#${name}'`, directive.fileId, range(directive));
    }
  }

  private fail(code: string, message: string, at: Token | null, directive: Token, severity: Severity = 'error'): void {
    this.bag.add(code, severity, message, directive.fileId, range(at ?? directive));
  }

  private handleVersion(directive: Token): void {
    if (this.version.declared) {
      this.fail(Codes.DuplicateVersion, 'Duplicate #version directive', null, directive);
      return;
    }
    if (this.seenItem) {
      this.fail(Codes.VersionNotFirst, '#version must be the first directive or token of the shader', null, directive);
    }
    this.version.declared = true;
    this.version.fileId = directive.fileId;
    this.version.range = range(directive);
    const children = directive.children ?? [];
    const numberToken = children[1];
    if (!numberToken || numberToken.kind !== 'int' || numberToken.suffix !== '') {
      this.fail(Codes.InvalidVersion, '#version needs a version number (for example #version 450)', numberToken ?? null, directive);
      return;
    }
    const profileToken = children[2];
    if (children.length > 3) {
      this.fail(Codes.InvalidVersion, `Unexpected '${children[3].text}' after #version`, children[3], directive);
    }
    const version = Number(numberToken.value);
    const profileText = profileToken ? (profileToken.isWord() ? profileToken.text : '?') : null;
    const check = checkVersionDirective(version, profileText, this.target.api);
    if (check.ok) {
      this.applyVersion(version, check.api, check.profile);
      return;
    }
    this.fail(check.code === 'version' ? Codes.InvalidVersion : Codes.InvalidProfile, check.message, check.code === 'version' ? numberToken : (profileToken ?? numberToken), directive);
    // Recover with the closest sensible meaning so the rest of the file is still analysed.
    if (ES_VERSIONS.includes(version)) {
      this.applyVersion(version, 'opengles', 'es');
    } else if (DESKTOP_VERSIONS.includes(version)) {
      this.applyVersion(version, this.target.api === 'vulkan' ? 'vulkan' : 'opengl', version >= 150 ? 'core' : 'compatibility');
    }
  }

  private applyVersion(version: number, api: ShaderTarget['api'], profile: ShaderTarget['profile']): void {
    this.target.version = version;
    this.target.api = api;
    this.target.profile = profile;
    this.version.version = version;
    this.version.profile = profile;
    this.rebuildPredefined();
  }

  private handleExtension(directive: Token): void {
    const children = directive.children ?? [];
    const nameToken = children[1];
    const colon = children[2];
    const behaviorToken = children[3];
    if (!nameToken || !nameToken.isWord()) {
      this.fail(Codes.InvalidExtension, '#extension needs an extension name', nameToken ?? null, directive);
      return;
    }
    if (!colon || !colon.isPunct(':')) {
      this.fail(Codes.InvalidExtension, "Expected ':' after the extension name", colon ?? nameToken, directive);
      return;
    }
    if (!behaviorToken || !BEHAVIORS.has(behaviorToken.text)) {
      this.fail(Codes.InvalidExtension, 'Expected one of require, enable, warn, disable', behaviorToken ?? colon, directive);
      return;
    }
    if (children.length > 4) {
      this.fail(Codes.InvalidExtension, `Unexpected '${children[4].text}' after the extension behavior`, children[4], directive);
    }
    const name = nameToken.text;
    const behavior = behaviorToken.text as ExtensionBehavior;
    const known = name === 'all' || isKnownExtension(name);
    this.extensionDirectives.push({ name, behavior, fileId: directive.fileId, range: range(directive), nameRange: range(nameToken), known });
    if (name === 'all') {
      if (behavior === 'require' || behavior === 'enable') {
        this.fail(Codes.InvalidExtension, "'all' can only be used with 'warn' or 'disable'", behaviorToken, directive);
      } else if (behavior === 'disable') {
        this.target.extensions.clear();
      }
      return;
    }
    if (!known && behavior !== 'disable') {
      if (behavior === 'require') {
        this.fail(Codes.InvalidExtension, `Extension '${name}' is not supported`, nameToken, directive);
      } else {
        this.fail(Codes.InvalidExtension, `Unknown extension '${name}'`, nameToken, directive, 'warning');
      }
    }
    this.target.extensions.set(name, behavior);
    if (behavior !== 'disable' && name === 'GL_GOOGLE_include_directive' && !this.target.extensions.has('GL_GOOGLE_cpp_style_line_directive')) {
      this.target.extensions.set('GL_GOOGLE_cpp_style_line_directive', 'enable');
    }
  }

  private handleDefine(directive: Token): void {
    const children = directive.children ?? [];
    const nameToken = children[1];
    if (!nameToken || !nameToken.isWord()) {
      this.fail(Codes.InvalidDefine, '#define needs a macro name', nameToken ?? null, directive);
      return;
    }
    const name = nameToken.text;
    if (!this.checkMacroName(name, nameToken, directive, 'define')) {
      return;
    }
    let params: string[] | null = null;
    let bodyStart = 2;
    const open = children[2];
    if (open && open.isPunct('(') && open.leading === '') {
      params = [];
      let index = 3;
      let closed = false;
      while (index < children.length) {
        const token = children[index];
        if (token.isPunct(')')) {
          closed = true;
          index++;
          break;
        }
        if (!token.isWord() || (params.length > 0 && !children[index - 1].isPunct(','))) {
          this.fail(Codes.InvalidDefine, `Unexpected '${token.text}' in the parameter list of macro '${name}'`, token, directive);
          return;
        }
        if (params.includes(token.text)) {
          this.fail(Codes.InvalidDefine, `Duplicate macro parameter '${token.text}'`, token, directive);
          return;
        }
        params.push(token.text);
        index++;
        if (children[index]?.isPunct(',')) {
          index++;
          if (children[index]?.isPunct(')')) {
            this.fail(Codes.InvalidDefine, 'Missing macro parameter after the comma', children[index], directive);
            return;
          }
        }
      }
      if (!closed) {
        this.fail(Codes.InvalidDefine, `Missing ')' in the parameter list of macro '${name}'`, children[children.length - 1], directive);
        return;
      }
      bodyStart = index;
    }
    const body = children.slice(bodyStart);
    const paste = body.find((token, index) => token.isPunct('##') && (index === 0 || index === body.length - 1));
    if (paste) {
      this.fail(Codes.InvalidDefine, "'##' cannot appear at either end of a macro body", paste, directive);
      return;
    }
    const definition: MacroDef = { name, params, body, fileId: directive.fileId, nameRange: range(nameToken), range: range(directive), predefined: false };
    const existing = this.macros.get(name);
    if (existing && !existing.predefined && !macrosEquivalent(existing, definition)) {
      this.bag.add(Codes.MacroRedefinition, 'error', `Redefinition of macro '${name}'`, directive.fileId, range(nameToken), {
        related: [{ fileId: existing.fileId, range: existing.nameRange, message: 'Previous definition' }],
      });
    }
    this.macros.set(name, definition);
    this.macroDefinitions.push(definition);
  }

  private checkMacroName(name: string, nameToken: Token, directive: Token, verb: 'define' | 'undef'): boolean {
    const existing = this.macros.get(name);
    if (name === 'defined' || name.startsWith('GL_') || name === '__LINE__' || name === '__FILE__' || existing?.predefined) {
      this.fail(Codes.ReservedMacroName, `'${name}' is reserved and cannot be ${verb === 'define' ? 'defined' : 'undefined'}`, nameToken, directive);
      return false;
    }
    if (name.includes('__')) {
      this.fail(Codes.ReservedMacroName, `Macro names containing '__' are reserved ('${name}')`, nameToken, directive, 'warning');
    }
    return true;
  }

  private handleUndef(directive: Token): void {
    const nameToken = directive.children?.[1];
    if (!nameToken || !nameToken.isWord()) {
      this.fail(Codes.InvalidDefine, '#undef needs a macro name', nameToken ?? null, directive);
      return;
    }
    if (this.checkMacroName(nameToken.text, nameToken, directive, 'undef')) {
      this.macros.delete(nameToken.text);
    }
  }

  private handlePragma(directive: Token, frame: Frame): void {
    const children = directive.children ?? [];
    const head = children[0];
    const raw = directive.text.slice(head ? head.end - directive.start : 1).trim();
    const nameToken = children[1];
    const name = nameToken && nameToken.isWord() ? nameToken.text : '';
    const open = raw.indexOf('(');
    const close = raw.lastIndexOf(')');
    const args = open >= 0 ? raw.slice(open + 1, close > open ? close : raw.length).trim() : raw.slice(name.length).trim();
    const info: PragmaInfo = { name, args, raw, fileId: directive.fileId, range: range(directive) };
    if (name === 'optimize' || name === 'debug') {
      if (args !== 'on' && args !== 'off') {
        this.fail(Codes.InvalidPragma, `#pragma ${name} expects (on) or (off)`, nameToken ?? null, directive, 'warning');
      }
    } else if (name === 'shader_stage' || name === 'stage') {
      const stage = stageFromName(args);
      if (stage) {
        info.stage = stage;
      } else {
        this.fail(Codes.InvalidPragma, `Unknown shader stage '${args}'`, nameToken ?? null, directive, 'warning');
      }
    } else if (name === 'once') {
      this.onceKeys.add(frame.file.key);
    }
    this.pragmas.push(info);
  }

  private handleLine(directive: Token): void {
    const children = directive.children ?? [];
    const expanded = new MacroExpander(this.host).expandAll(children.slice(1));
    const lineToken = expanded[0];
    const fileToken = expanded[1];
    const valid =
      lineToken !== undefined &&
      lineToken.kind === 'int' &&
      expanded.length <= 2 &&
      (fileToken === undefined || fileToken.kind === 'int' || (fileToken.kind === 'string' && this.target.extensions.has('GL_GOOGLE_cpp_style_line_directive')));
    if (!valid) {
      this.fail(Codes.InvalidLine, "#line expects a line number, optionally followed by a source string number (or a quoted file name with GL_GOOGLE_cpp_style_line_directive)", children[1] ?? null, directive);
      return;
    }
    const file = fileToken === undefined ? null : fileToken.kind === 'int' ? Number(fileToken.value) : fileToken.text.slice(1, -1);
    const directiveLine = this.sourceMap.file(directive.fileId).source.lineAt(directive.start);
    this.lineDirectives.push({ fileId: directive.fileId, directiveLine, line: Number(lineToken.value), file });
  }

  private handleInclude(directive: Token, frame: Frame): void {
    const extensions = this.target.extensions;
    const enabledExtension = (name: string): boolean => {
      const behavior = extensions.get(name);
      return behavior !== undefined && behavior !== 'disable';
    };
    if (!enabledExtension('GL_GOOGLE_include_directive') && !enabledExtension('GL_ARB_shading_language_include')) {
      this.fail(Codes.IncludeNeedsExtension, '#include requires #extension GL_GOOGLE_include_directive : enable', directive.children?.[0] ?? null, directive);
    }
    const children = directive.children ?? [];
    const first = children[1];
    let path = '';
    let kind: IncludeKind = 'quote';
    if (first && first.kind === 'string' && first.text.length >= 2 && first.text.endsWith('"')) {
      path = first.text.slice(1, -1);
    } else if (first && first.isPunct('<')) {
      const closeIndex = children.findIndex((token, index) => index > 1 && token.isPunct('>'));
      if (closeIndex < 0) {
        this.fail(Codes.InvalidDefine, "Missing '>' in #include", first, directive);
        return;
      }
      kind = 'angle';
      path = directive.text.slice(first.end - directive.start, children[closeIndex].start - directive.start).trim();
    } else {
      this.fail(Codes.InvalidDefine, '#include expects "file" or <file>', first ?? null, directive);
      return;
    }
    const info: IncludeInfo = { path, kind, fileId: directive.fileId, range: range(directive), resolvedKey: null, resolvedFileId: null };
    this.includes.push(info);
    if (this.frames.length > this.maxIncludeDepth) {
      this.fail(Codes.IncludeDepth, `#include nesting is deeper than ${this.maxIncludeDepth} levels`, first ?? null, directive);
      return;
    }
    const resolved = this.options.resolver ? this.options.resolver(frame.file.key, path, kind) : null;
    if (resolved === null) {
      const searched = this.options.includePaths?.length ? ` (searched: ${this.options.includePaths.join(', ')})` : '';
      this.fail(Codes.UnresolvedInclude, `Cannot find include file '${path}'${searched}`, first ?? null, directive);
      return;
    }
    info.resolvedKey = resolved.id;
    const chain = this.frames.map((entry) => entry.file.key);
    if (chain.includes(resolved.id)) {
      this.fail(Codes.IncludeCycle, `Include cycle: ${[...chain.slice(chain.indexOf(resolved.id)), resolved.id].join(' → ')}`, first ?? null, directive);
      return;
    }
    const file = this.sourceMap.addFile(resolved.id, resolved.text, { fileId: frame.file.id, range: range(directive) });
    info.resolvedFileId = file.id;
    if (this.onceKeys.has(resolved.id)) {
      return;
    }
    let tokens = this.lexCache.get(file.id);
    if (tokens === undefined) {
      const lexed = lex(file.source, { fileId: file.id, classify: 'none' });
      this.bag.items.push(...lexed.diagnostics);
      tokens = lexed.tokens;
      this.lexCache.set(file.id, tokens);
    }
    this.frames.push({ file, tokens, position: 0 });
  }

  // --- conditionals -------------------------------------------------------------------------------------------------

  private handleIf(directive: Token, name: string, frameIndex: number): void {
    const parentActive = this.isActive();
    const value = parentActive ? this.evaluateIf(directive, name) : false;
    const conditional: Conditional = {
      parentActive,
      taken: parentActive && value,
      active: parentActive && value,
      sawElse: false,
      frameIndex,
      fileId: directive.fileId,
      directive,
      skipStart: parentActive && !value ? directive.end : null,
    };
    this.conditionals.push(conditional);
  }

  private handleBranch(directive: Token, name: string, frameIndex: number, frame: Frame): void {
    const top = this.conditionals[this.conditionals.length - 1];
    if (top === undefined || top.frameIndex !== frameIndex) {
      this.fail(Codes.UnmatchedConditional, `#${name} without a matching #if`, null, directive);
      return;
    }
    this.closeSkip(top, directive.start, frame.file.id);
    if (name === 'endif') {
      this.conditionals.pop();
      return;
    }
    if (top.sawElse) {
      this.fail(Codes.ElseAfterElse, `#${name} after #else`, null, directive);
    }
    if (name === 'else') {
      top.sawElse = true;
    }
    if (!top.parentActive) {
      return;
    }
    let value = false;
    if (!top.taken) {
      value = name === 'else' ? true : this.evaluateIf(directive, 'elif');
    }
    top.active = value;
    top.taken = top.taken || value;
    top.skipStart = value ? null : directive.end;
  }

  private closeSkip(conditional: Conditional, end: number, fileId: number): void {
    if (conditional.skipStart !== null && conditional.parentActive && end > conditional.skipStart) {
      this.inactiveRanges.push({ fileId, start: conditional.skipStart, end });
    }
    conditional.skipStart = null;
  }

  private evaluateIf(directive: Token, name: string): boolean {
    const children = directive.children ?? [];
    if (name === 'ifdef' || name === 'ifndef') {
      const nameToken = children[1];
      if (!nameToken || !nameToken.isWord()) {
        this.fail(Codes.InvalidCondition, `#${name} needs a macro name`, nameToken ?? null, directive);
        return false;
      }
      if (children.length > 2) {
        this.fail(Codes.InvalidCondition, `Unexpected '${children[2].text}' after #${name}`, children[2], directive, 'warning');
      }
      const defined = this.isDefined(nameToken.text);
      return name === 'ifdef' ? defined : !defined;
    }
    const prepared: Token[] = [];
    const tokens = children.slice(1);
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index];
      if (token.kind === 'identifier' && token.text === 'defined') {
        let cursor = index + 1;
        const parenthesized = tokens[cursor]?.isPunct('(') ?? false;
        if (parenthesized) {
          cursor++;
        }
        const target = tokens[cursor];
        if (!target || !target.isWord()) {
          this.fail(Codes.InvalidCondition, "'defined' needs a macro name", target ?? token, directive);
          return false;
        }
        cursor++;
        if (parenthesized) {
          if (!tokens[cursor]?.isPunct(')')) {
            this.fail(Codes.InvalidCondition, "Missing ')' after 'defined(' name", tokens[cursor] ?? target, directive);
            return false;
          }
          cursor++;
        }
        prepared.push(intToken(this.isDefined(target.text) ? 1 : 0, token));
        index = cursor - 1;
        continue;
      }
      prepared.push(token);
    }
    const expanded = new MacroExpander(this.host).expandAll(prepared);
    const result = evaluateCondition(expanded, {
      onUnknownIdentifier: (token) => {
        if (this.options.warnUndefinedInConditions) {
          this.fail(Codes.UndefinedInCondition, `'${token.text}' is not defined; it evaluates to 0`, token.origin ? children[1] ?? null : token, directive, 'warning');
        }
      },
    });
    if (result.error) {
      const at = result.error.token && result.error.token.fileId === directive.fileId && result.error.token.origin === null ? result.error.token : null;
      this.fail(result.error.code, result.error.message, at, directive);
      return false;
    }
    return result.value !== 0;
  }

  // --- post pass ----------------------------------------------------------------------------------------------------

  private enabled(...names: string[]): boolean {
    return names.some((name) => {
      const behavior = this.target.extensions.get(name);
      return behavior !== undefined && behavior !== 'disable';
    });
  }

  /** Skipped `#if` regions need not be valid GLSL: drop lexical diagnostics that fall inside them. */
  private dropDiagnosticsInInactiveRanges(): void {
    const lexical = new Set<string>([Codes.UnexpectedCharacter, Codes.MalformedNumber, Codes.IntegerTooLarge]);
    const items = this.bag.items;
    const kept = items.filter(
      (item) => !lexical.has(item.code) || !this.inactiveRanges.some((region) => region.fileId === item.fileId && item.range.start >= region.start && item.range.end <= region.end),
    );
    items.length = 0;
    items.push(...kept);
  }

  private finish(tokens: Token[]): void {
    this.dropDiagnosticsInInactiveRanges();
    if (!this.version.declared) {
      const given = this.options.target?.version;
      const message = given === undefined ? 'No #version directive: assuming GLSL 1.10' : `No #version directive: using the configured target (GLSL ${given})`;
      this.bag.add(Codes.NoVersion, 'hint', message, 0, { start: 0, end: 0 });
    }
    const target = this.target;
    const int64 = this.enabled(...INT64_EXTENSIONS);
    const half = this.enabled(...HALF_EXTENSIONS);
    const double = (target.api !== 'opengles' && target.version >= 400) || this.enabled(...DOUBLE_LITERAL_EXTENSIONS);
    for (const token of tokens) {
      if (token.kind === 'identifier') {
        const status = keywordStatus(token.text, target);
        if (status !== 'identifier') {
          token.kind = 'keyword';
          token.category = status === 'reserved' ? 'reserved' : (KEYWORDS.get(token.text)?.category ?? '');
        }
      } else if ((token.kind === 'int' || token.kind === 'float') && token.suffix !== '' && token.origin === null) {
        const suffix = token.suffix.toLowerCase();
        let needs: string | null = null;
        if (token.kind === 'int' && suffix.includes('l') && !int64) {
          needs = '64-bit integer literals need GL_ARB_gpu_shader_int64 or GL_EXT_shader_explicit_arithmetic_types_int64';
        } else if (token.kind === 'float' && suffix === 'hf' && !half) {
          needs = "'hf' (half-precision) literals need GL_EXT_shader_explicit_arithmetic_types_float16";
        } else if (token.kind === 'float' && suffix === 'lf' && !double) {
          needs = "'lf' (double-precision) literals need GLSL 4.00 or GL_ARB_gpu_shader_fp64";
        }
        if (needs !== null) {
          this.bag.error(Codes.LiteralSuffixNeedsExtension, needs, token.fileId, range(token));
        }
      }
    }
  }
}

export function preprocess(source: string, options: PreprocessOptions = {}): PreprocessResult {
  return new Preprocessor(source, options).run();
}
