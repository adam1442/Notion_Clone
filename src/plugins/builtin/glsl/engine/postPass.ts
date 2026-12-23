// Post-processing of the preprocessor output: keyword classification for the final target, literal-suffix legality,
// and dropping lexical noise from skipped `#if` regions.
import { Codes } from './diagnostics';
import type { DiagnosticBag } from './diagnostics';
import { KEYWORDS, keywordStatus } from './keywords';
import type { InactiveRange } from './preprocessorTypes';
import type { ShaderTarget } from './targets';
import type { Token } from './tokens';

const INT64_EXTENSIONS = ['GL_ARB_gpu_shader_int64', 'GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_int64', 'GL_NV_gpu_shader5', 'GL_AMD_gpu_shader_int64'];
const HALF_EXTENSIONS = ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_float16', 'GL_AMD_gpu_shader_half_float', 'GL_NV_gpu_shader5'];
const DOUBLE_LITERAL_EXTENSIONS = ['GL_ARB_gpu_shader_fp64', 'GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_float64', 'GL_NV_gpu_shader5'];

/** Skipped `#if` regions need not be valid GLSL: drop lexical diagnostics that fall inside them. */
export function dropDiagnosticsInInactiveRanges(bag: DiagnosticBag, inactiveRanges: readonly InactiveRange[]): void {
  const lexical = new Set<string>([Codes.UnexpectedCharacter, Codes.MalformedNumber, Codes.IntegerTooLarge]);
  const items = bag.items;
  const kept = items.filter(
    (item) => !lexical.has(item.code) || !inactiveRanges.some((region) => region.fileId === item.fileId && item.range.start >= region.start && item.range.end <= region.end),
  );
  items.length = 0;
  items.push(...kept);
}

function isEnabled(target: ShaderTarget, names: readonly string[]): boolean {
  return names.some((name) => {
    const behavior = target.extensions.get(name);
    return behavior !== undefined && behavior !== 'disable';
  });
}

/** Turns identifiers into keywords for the final target and checks literal suffixes against version/extensions. */
export function classifyAndCheckTokens(tokens: readonly Token[], target: ShaderTarget, bag: DiagnosticBag): void {
  const int64 = isEnabled(target, INT64_EXTENSIONS);
  const half = isEnabled(target, HALF_EXTENSIONS);
  const double = (target.api !== 'opengles' && target.version >= 400) || isEnabled(target, DOUBLE_LITERAL_EXTENSIONS);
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
        bag.error(Codes.LiteralSuffixNeedsExtension, needs, token.fileId, { start: token.start, end: token.end });
      }
    }
  }
}
