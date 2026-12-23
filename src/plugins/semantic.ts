/**
 * Semantic-token legend mapping for plugin providers (helper for the GLSL editor integration, Agent 08).
 *
 * The application has ONE shared legend (`features/editor/monaco/semanticLegend.ts`, append-only: the indices of
 * existing types never change). A plugin has its own legend; its tokens are re-encoded onto the shared legend so that
 * themes style them consistently. Types the shared legend does not know are looked up in `extraTypes` (types
 * appended by plugins through `contributes.semanticTokenTypes`); anything else is dropped.
 * Pure functions, no imports — runs in Node.
 */

export interface TargetLegend {
  types: readonly string[];
  modifiers: readonly string[];
}

export interface SourceLegend {
  tokenTypes: readonly string[];
  tokenModifiers: readonly string[];
}

/** Append-only registry of plugin-contributed token types (never reorders, never removes). */
export class ExtraTokenTypes {
  private readonly list: string[] = [];

  constructor(private readonly shared: readonly string[]) {}

  add(type: string): number {
    const sharedIndex = this.shared.indexOf(type);
    if (sharedIndex >= 0) return sharedIndex;
    let i = this.list.indexOf(type);
    if (i < 0) i = this.list.push(type) - 1;
    return this.shared.length + i;
  }

  /** The full legend types: shared followed by extras. */
  all(): string[] {
    return [...this.shared, ...this.list];
  }
}

/**
 * Re-encodes LSP-style relative token data (deltaLine, deltaStart, length, type, modifiers) from the plugin legend to
 * the target legend. When `languageId` is given and the target has a `lang-<id>` modifier, it is added to every token.
 */
export function remapSemanticTokens(data: readonly number[], source: SourceLegend, target: TargetLegend, languageId?: string): number[] {
  const typeMap = source.tokenTypes.map((t) => target.types.indexOf(t));
  const modMap = source.tokenModifiers.map((m) => target.modifiers.indexOf(m));
  const langBit = languageId ? target.modifiers.indexOf(`lang-${languageId}`) : -1;
  const out: number[] = [];
  let prevLine = 0;
  let prevStart = 0;
  let outLine = 0;
  let outStart = 0;
  for (let i = 0; i + 4 < data.length; i += 5) {
    const dLine = data[i];
    const dStart = data[i + 1];
    const line = prevLine + dLine;
    const start = dLine === 0 ? prevStart + dStart : dStart;
    prevLine = line;
    prevStart = start;
    const mapped = typeMap[data[i + 3]];
    if (mapped === undefined || mapped < 0) continue; // unknown type: drop the token
    let bits = 0;
    const sourceBits = data[i + 4];
    for (let b = 0; b < modMap.length; b++) if (sourceBits & (1 << b) && modMap[b] >= 0) bits |= 1 << modMap[b];
    if (langBit >= 0) bits |= 1 << langBit;
    const relLine = line - outLine;
    const relStart = relLine === 0 ? start - outStart : start;
    out.push(relLine, relStart, data[i + 2], mapped, bits);
    outLine = line;
    outStart = start;
  }
  return out;
}
