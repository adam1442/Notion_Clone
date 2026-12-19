/**
 * Cheap, local type knowledge for postfix templates. No semantic model is consulted: we look at literals, well-known
 * method names and the closest declaration of the identifier in the same file. When nothing is known `known` is false and
 * type-sensitive templates are still offered (ranked lower).
 */
export type Kind = 'bool' | 'enumerable' | 'nullable';
export interface KindInfo { known: boolean; kinds: ReadonlySet<Kind>; len: 'Length' | 'Count' | null }

const UNKNOWN: KindInfo = { known: false, kinds: new Set(), len: null };
const VALUE_TYPES = /^(?:int|long|short|byte|sbyte|uint|ulong|ushort|double|float|decimal|char|bool|nint|nuint|DateTime|DateOnly|TimeOnly|TimeSpan|Guid|Int32|Int64|Boolean|Double|Decimal|DateTimeOffset)$/;
const LIST_LIKE = /^(?:[\w.]+\.)?(?:List|IList|ICollection|IReadOnlyList|IReadOnlyCollection|HashSet|ISet|Queue|Stack|ObservableCollection|Collection|ReadOnlyCollection|ImmutableList|SortedSet|LinkedList|Dictionary|IDictionary|IReadOnlyDictionary|SortedDictionary|ConcurrentDictionary|BindingList)\b/;
const SEQ_LIKE = /^(?:[\w.]+\.)?(?:IEnumerable|IAsyncEnumerable|IQueryable|Span|ReadOnlySpan|Memory|ImmutableArray|Array)\b/;
const BOOL_CALL = /^(?:Any|All|Contains|StartsWith|EndsWith|Equals|IsNullOrEmpty|IsNullOrWhiteSpace|TryGetValue|TryParse|Exists|HasFlag|Remove|CanExecute|ContainsKey|SequenceEqual|Is[A-Z]\w*|Has[A-Z]\w*|Can[A-Z]\w*|Try[A-Z]\w*)$/;
const SEQ_CALL = /^(?:Where|Select|SelectMany|OrderBy|OrderByDescending|ThenBy|Take|Skip|Distinct|ToList|ToArray|ToDictionary|Cast|OfType|Reverse|Concat|Union|Except|Intersect|GroupBy|Split|AsEnumerable|Zip|Range|Repeat|ToHashSet|GetFiles|GetDirectories|EnumerateFiles|Keys|Values)$/;
const NOT_A_TYPE = new Set(['return', 'new', 'else', 'in', 'await', 'throw', 'case', 'is', 'as', 'using', 'out', 'ref', 'yield', 'goto', 'typeof', 'nameof', 'default', 'when', 'and', 'or', 'not']);

export function classifyType(typeText: string): KindInfo {
  const t = typeText.trim();
  const base = t.replace(/\?$/, '');
  if (!base || base === 'var') return UNKNOWN;
  const kinds = new Set<Kind>();
  let len: KindInfo['len'] = null;
  if (/^(?:bool|Boolean)$/.test(base)) kinds.add('bool');
  if (/\[\s*,*\s*\]$/.test(base)) { kinds.add('enumerable'); len = 'Length'; }
  else if (base === 'string' || base === 'String') { kinds.add('enumerable'); len = 'Length'; }
  else if (LIST_LIKE.test(base)) { kinds.add('enumerable'); len = 'Count'; }
  else if (SEQ_LIKE.test(base)) { kinds.add('enumerable'); len = /Span|Memory|Array/.test(base) ? 'Length' : null; }
  if (t.endsWith('?') || (!VALUE_TYPES.test(base) && !base.startsWith('('))) kinds.add('nullable');
  return { known: true, kinds, len };
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function lookupDeclaration(name: string, text: string, offset: number): KindInfo {
  if (text.length > 400_000) return UNKNOWN;
  const re = new RegExp(`(?:^|[\\s(,;{}])((?:[\\p{L}_][\\p{L}\\p{N}_.]*)(?:<[^;(){}=]*>)?(?:\\[[,\\s]*\\])*\\??)\\s+${esc(name)}\\s*(?=[=;,)]|\\{|=>|\\bin\\b|\\s*$)`, 'gmu');
  let before: string | undefined;
  let after: string | undefined;
  for (const m of text.matchAll(re)) {
    const type = m[1];
    if (NOT_A_TYPE.has(type)) continue;
    if ((m.index ?? 0) < offset) before = type; else { after ??= type; break; }
  }
  const type = before ?? after;
  return type ? classifyType(type) : UNKNOWN;
}

export function inferKinds(expr: string, fileText: string, offset: number): KindInfo {
  const e = expr.replace(/^await\s+/, '').trim();
  if (!e) return UNKNOWN;
  if (e === 'true' || e === 'false') return { known: true, kinds: new Set<Kind>(['bool']), len: null };
  if (/^[$@]*"/.test(e)) return classifyType('string');
  if (/^'/.test(e) || /^\d/.test(e)) return { known: true, kinds: new Set(), len: null };
  const nw = /^new\s+([\w.]+(?:<[^()]*>)?(?:\[[^\]]*\])?)/.exec(e);
  if (nw) {
    const k = classifyType(nw[1].replace(/\[[^\]]*\]$/, '[]'));
    const kinds = new Set(k.kinds);
    kinds.delete('nullable');
    return { known: true, kinds, len: k.len };
  }
  if (/(?:==|!=|<=|>=|&&|\|\|)/.test(e.replace(/"[^"]*"/g, '')) || /\sis\s/.test(e)) return { known: true, kinds: new Set<Kind>(['bool']), len: null };
  const m = /(?:^|\.|\?\.)([\p{L}_][\p{L}\p{N}_]*)\s*(\((?:.|\n)*\))?(\[(?:.|\n)*\])?\s*$/u.exec(e);
  if (!m) return UNKNOWN;
  const [, name, call, index] = m;
  if (call) {
    if (BOOL_CALL.test(name)) return { known: true, kinds: new Set<Kind>(['bool']), len: null };
    if (SEQ_CALL.test(name)) return { known: true, kinds: new Set<Kind>(['enumerable', 'nullable']), len: /^(?:ToArray|Split|GetFiles|GetDirectories)$/.test(name) ? 'Length' : /^(?:ToList|ToDictionary|ToHashSet)$/.test(name) ? 'Count' : null };
    return UNKNOWN;
  }
  if (index) return UNKNOWN;
  const declared = lookupDeclaration(name, fileText, offset);
  if (declared.known) return declared;
  if (/^(?:Is|Has|Can|Should|Are)[A-Z]/.test(name)) return { known: true, kinds: new Set<Kind>(['bool']), len: null };
  return UNKNOWN;
}

export type Applicable = 'any' | Kind;
/** `maybe` = type not known (offered, ranked lower); `no` = type known and not applicable (hidden). */
export function appliesTo(app: Applicable, info: KindInfo): 'yes' | 'maybe' | 'no' {
  if (app === 'any') return 'yes';
  if (!info.known) return 'maybe';
  return info.kinds.has(app) ? 'yes' : 'no';
}
