// Source text, positions and the source map of the GLSL engine.
//
// All offsets are UTF-16 code-unit offsets (what JavaScript strings and Monaco use). Lines and columns are 0-based.
// A column counts UTF-16 units too, so a non-BMP character (emoji) occupies two columns — exactly like Monaco.

export interface TextRange {
  readonly start: number;
  readonly end: number;
}

export interface Position {
  readonly line: number;
  readonly column: number;
}

export function makeRange(start: number, end: number): TextRange {
  return { start, end };
}

export function rangeContains(range: TextRange, offset: number): boolean {
  return offset >= range.start && offset < range.end;
}

/** Like `rangeContains`, but the position right behind the last character also counts (caret at identifier end). */
export function rangeTouches(range: TextRange, offset: number): boolean {
  return offset >= range.start && offset <= range.end;
}

const CR = 13;
const LF = 10;

/** Immutable text with a line table. CRLF, LF and lone CR all terminate a line. */
export class SourceText {
  readonly text: string;
  /** Offset of the first character of every line; `lineStarts[0] === 0`. */
  readonly lineStarts: readonly number[];

  constructor(text: string) {
    this.text = text;
    const starts: number[] = [0];
    for (let index = 0; index < text.length; index++) {
      const code = text.charCodeAt(index);
      if (code === LF) {
        starts.push(index + 1);
      } else if (code === CR) {
        if (text.charCodeAt(index + 1) === LF) {
          index++;
        }
        starts.push(index + 1);
      }
    }
    this.lineStarts = starts;
  }

  get length(): number {
    return this.text.length;
  }

  get lineCount(): number {
    return this.lineStarts.length;
  }

  /** Line containing `offset` (binary search, O(log n)). Offsets are clamped to the text. */
  lineAt(offset: number): number {
    const clamped = Math.max(0, Math.min(offset, this.text.length));
    let low = 0;
    let high = this.lineStarts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.lineStarts[middle] <= clamped) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return low;
  }

  positionAt(offset: number): Position {
    const clamped = Math.max(0, Math.min(offset, this.text.length));
    const line = this.lineAt(clamped);
    return { line, column: clamped - this.lineStarts[line] };
  }

  /** Offset of the end of the line's content (before its terminator). */
  lineContentEnd(line: number): number {
    const clampedLine = Math.max(0, Math.min(line, this.lineStarts.length - 1));
    let end = clampedLine + 1 < this.lineStarts.length ? this.lineStarts[clampedLine + 1] : this.text.length;
    while (end > this.lineStarts[clampedLine]) {
      const code = this.text.charCodeAt(end - 1);
      if (code === LF || code === CR) {
        end--;
      } else {
        break;
      }
    }
    return end;
  }

  /** Inverse of `positionAt`. Lines/columns beyond the text are clamped to the nearest valid offset. */
  offsetAt(line: number, column: number): number {
    if (line < 0) {
      return 0;
    }
    if (line >= this.lineStarts.length) {
      return this.text.length;
    }
    const start = this.lineStarts[line];
    const end = this.lineContentEnd(line);
    return Math.max(start, Math.min(start + column, end));
  }

  slice(range: TextRange): string {
    return this.text.slice(range.start, range.end);
  }

  /** Moves an offset that points between the two halves of a surrogate pair back to the pair's start. */
  snapToCodePoint(offset: number): number {
    if (offset > 0 && offset < this.text.length) {
      const low = this.text.charCodeAt(offset);
      const high = this.text.charCodeAt(offset - 1);
      if (low >= 0xdc00 && low <= 0xdfff && high >= 0xd800 && high <= 0xdbff) {
        return offset - 1;
      }
    }
    return offset;
  }
}

/** Where a token produced by a macro expansion came from. Chains through nested expansions. */
export interface ExpansionOrigin {
  readonly macro: string;
  /** Outermost call site (the macro name up to the closing parenthesis) in the file that contains the call. */
  readonly invocation: { readonly fileId: number; readonly range: TextRange };
  /** The macro's name in its `#define`. */
  readonly definition: { readonly fileId: number; readonly range: TextRange };
  /** The expansion this one was nested in (`#define A B` / `#define B 1`: the token `1` has origin B whose parent is A). */
  readonly parent: ExpansionOrigin | null;
}

export interface IncludeEdge {
  readonly fileId: number;
  readonly range: TextRange;
}

export interface SourceFile {
  readonly id: number;
  /** Key handed out by the include resolver (or the document key of the main file). */
  readonly key: string;
  readonly source: SourceText;
  readonly includedFrom: IncludeEdge | null;
}

export interface LocatedToken {
  readonly fileId: number;
  readonly start: number;
  readonly end: number;
  readonly origin: ExpansionOrigin | null;
}

export interface ResolvedLocation {
  readonly fileId: number;
  readonly range: TextRange;
  /** Innermost macro first. Empty when the token was written literally in the file. */
  readonly expandedFrom: readonly ExpansionOrigin[];
}

/** Owns every source file of one preprocessing run (file 0 is the main file) and maps tokens back to their origin. */
export class SourceMap {
  readonly files: SourceFile[] = [];
  private readonly byKey = new Map<string, number>();

  addFile(key: string, text: string, includedFrom: IncludeEdge | null): SourceFile {
    const existing = this.byKey.get(key);
    if (existing !== undefined) {
      return this.files[existing];
    }
    const file: SourceFile = { id: this.files.length, key, source: new SourceText(text), includedFrom };
    this.files.push(file);
    this.byKey.set(key, file.id);
    return file;
  }

  file(id: number): SourceFile {
    return this.files[id];
  }

  fileIdOf(key: string): number | undefined {
    return this.byKey.get(key);
  }

  /** The file chain that led to `fileId`, outermost (main file) first, `fileId` last. */
  includeChain(fileId: number): number[] {
    const chain: number[] = [];
    const seen = new Set<number>();
    let current: SourceFile | undefined = this.files[fileId];
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      chain.unshift(current.id);
      current = current.includedFrom ? this.files[current.includedFrom.fileId] : undefined;
    }
    return chain;
  }

  /** Where the user wrote the token: its own range, or — for macro output — the range of the outermost call. */
  resolve(token: LocatedToken): ResolvedLocation {
    const expandedFrom: ExpansionOrigin[] = [];
    let origin = token.origin;
    while (origin) {
      expandedFrom.push(origin);
      origin = origin.parent;
    }
    if (expandedFrom.length === 0) {
      return { fileId: token.fileId, range: { start: token.start, end: token.end }, expandedFrom };
    }
    const outermost = expandedFrom[expandedFrom.length - 1];
    return { fileId: outermost.invocation.fileId, range: outermost.invocation.range, expandedFrom };
  }

  /** The text of a token as written in its file (not the expansion). */
  originalText(token: LocatedToken): string {
    const location = this.resolve(token);
    return this.files[location.fileId].source.slice(location.range);
  }
}
