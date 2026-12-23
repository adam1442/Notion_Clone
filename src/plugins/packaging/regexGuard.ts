/**
 * Guards for regular expressions that come from untrusted plugin data (Monarch grammars, indentation rules, …).
 *
 * V8's regex engine backtracks, so a hostile pattern such as `(a+)+$` can freeze the UI thread. We cannot interrupt a
 * running regex, therefore the check is layered:
 *   1. size limit,
 *   2. conservative STATIC rejection of the well-known catastrophic shapes (nested quantifiers, quantified
 *      alternations with overlapping branches, backreferences),
 *   3. a small EXECUTION budget on pathological inputs (only reached when the static check passed).
 * The static check is deliberately conservative: a few harmless patterns are rejected too; authors can rewrite them.
 */

export const MAX_REGEX_LENGTH = 600;
const BUDGET_MS = 25;

export interface RegexVerdict {
  ok: boolean;
  reason?: string;
}

const reject = (reason: string): RegexVerdict => ({ ok: false, reason });

/** Finds the index of the group closing the one opened at `open`, skipping escapes and character classes. */
function closingParen(src: string, open: number): number {
  let depth = 0;
  let inClass = false;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (inClass) {
      if (ch === ']') inClass = false;
      continue;
    }
    if (ch === '[') inClass = true;
    else if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i;
  }
  return -1;
}

/** Strips escapes and character classes so quantifier detection does not trip over `[+*]` or `\+`. */
const simplify = (body: string): string => body.replace(/\\./g, 'e').replace(/\[(?:\\.|[^\]\\])*\]/g, 'c');
const hasUnboundedQuantifier = (body: string): boolean => /[+*]|\{\d+,\d*\}/.test(simplify(body));
const isQuantifierAt = (src: string, i: number): boolean => src[i] === '+' || src[i] === '*' || (src[i] === '{' && /^\{\d+,\d*\}/.test(src.slice(i)));

function staticCheck(src: string): RegexVerdict {
  if (/\\[1-9]|\\k</.test(src)) return reject('back-references are not allowed');
  let inClass = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (inClass) {
      if (ch === ']') inClass = false;
      continue;
    }
    if (ch === '[') {
      inClass = true;
      continue;
    }
    if (ch !== '(') continue;
    const close = closingParen(src, i);
    if (close < 0) continue; // the RegExp constructor reports the syntax error
    if (!isQuantifierAt(src, close + 1)) continue;
    const body = src.slice(i + 1, close);
    if (hasUnboundedQuantifier(body)) return reject('nested quantifiers can backtrack catastrophically');
    if (simplify(body).includes('|')) {
      // `(a|a)*` style: alternation under an unbounded quantifier. Allowed only when every branch is a plain literal
      // word and the branches start with distinct characters.
      const branches = body.replace(/^\?:/, '').split('|');
      const firsts = branches.map((b) => b[0] ?? '');
      const plain = branches.every((b) => /^[\w\s-]+$/.test(b));
      if (!plain || new Set(firsts).size !== firsts.length) return reject('quantified alternation with overlapping branches');
    }
  }
  return { ok: true };
}

/** Inputs that trigger the classic blow-ups: long runs of one class followed by a mismatching tail. */
function pathologicalInputs(): string[] {
  return ['a'.repeat(1500) + '!', ' '.repeat(1500) + 'x', '"'.repeat(800), '/*'.repeat(600), '0'.repeat(1500) + 'z', 'ab'.repeat(750) + '\n'];
}

export function checkRegexSource(source: string, flags = ''): RegexVerdict {
  if (typeof source !== 'string') return reject('pattern must be a string');
  if (source.length > MAX_REGEX_LENGTH) return reject(`pattern longer than ${MAX_REGEX_LENGTH} characters`);
  let compiled: RegExp;
  try {
    compiled = new RegExp(source, flags);
  } catch (e) {
    return reject(`does not compile: ${e instanceof Error ? e.message : String(e)}`);
  }
  const staticVerdict = staticCheck(source);
  if (!staticVerdict.ok) return staticVerdict;
  for (const input of pathologicalInputs()) {
    const start = Date.now();
    compiled.lastIndex = 0;
    compiled.test(input);
    if (Date.now() - start > BUDGET_MS) return reject(`exceeded the ${BUDGET_MS} ms execution budget on a pathological input`);
  }
  return { ok: true };
}
