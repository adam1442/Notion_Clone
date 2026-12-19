import { getSetting } from '@/features/settings/api';
import type { Applicable } from './exprKind';

export interface PostfixTemplate {
  key: string;
  description: string;
  /** `$EXPR$` = the expression, `$END$` = final caret, `$LEN$` = Length/Count, `$name$` = editable placeholder (default text = name). */
  template: string;
  applicableWhen: Applicable;
  builtIn: boolean;
  /** Built-in only: `.sel` selects the expression instead of inserting text. */
  special?: 'select';
}

const B = (key: string, description: string, template: string, applicableWhen: Applicable = 'any', special?: 'select'): PostfixTemplate => ({ key, description, template, applicableWhen, builtIn: true, special });
const BLOCK = '\n{\n\t$END$\n}';

export const BUILTIN_TEMPLATES: readonly PostfixTemplate[] = [
  B('if', 'Checks a boolean expression', `if ($EXPR$)${BLOCK}`, 'bool'),
  B('else', 'Checks that a boolean expression is false', `if (!$EXPR$)${BLOCK}`, 'bool'),
  B('not', 'Negates a boolean expression', '!$EXPR$', 'bool'),
  B('null', 'Checks that the value is null', `if ($EXPR$ == null)${BLOCK}`, 'nullable'),
  B('notnull', 'Checks that the value is not null', `if ($EXPR$ != null)${BLOCK}`, 'nullable'),
  B('foreach', 'Iterates over a collection', `foreach (var $item$ in $EXPR$)${BLOCK}`, 'enumerable'),
  B('for', 'Iterates a collection by index', `for (var $i$ = 0; $i$ < $EXPR$.$LEN$; $i$++)${BLOCK}`, 'enumerable'),
  B('forr', 'Iterates a collection by index, backwards', `for (var $i$ = $EXPR$.$LEN$ - 1; $i$ >= 0; $i$--)${BLOCK}`, 'enumerable'),
  B('while', 'Loops while a boolean expression is true', `while ($EXPR$)${BLOCK}`, 'bool'),
  B('var', 'Introduces a local variable', 'var $name$ = $EXPR$;$END$'),
  B('return', 'Returns the value', 'return $EXPR$;'),
  B('throw', 'Throws the exception object', 'throw $EXPR$;'),
  B('await', 'Awaits the task', 'await $EXPR$'),
  B('using', 'Wraps the disposable in a using block', `using ($EXPR$)${BLOCK}`),
  B('lock', 'Wraps the object in a lock block', `lock ($EXPR$)${BLOCK}`),
  B('new', 'Creates an instance of the type', 'new $EXPR$($END$)'),
  B('cw', 'Writes the value with Console.WriteLine', 'Console.WriteLine($EXPR$);'),
  B('arg', 'Throws if the argument is null', 'ArgumentNullException.ThrowIfNull($EXPR$);', 'nullable'),
  B('try', 'Wraps the statement in try/catch', 'try\n{\n\t$EXPR$;\n}\ncatch (Exception $ex$)\n{\n\t$END$\n}'),
  B('sel', 'Selects the whole expression (then surround / wrap it)', '', 'any', 'select'),
  B('par', 'Wraps the expression in parentheses', '($EXPR$)'),
  B('is', 'Type test', '$EXPR$ is $Type$'),
  B('as', 'Safe cast', '$EXPR$ as $Type$'),
  B('cast', 'Explicit cast', '(($Type$)$EXPR$)'),
  B('typeof', 'typeof(type)', 'typeof($EXPR$)'),
  B('nameof', 'nameof(member)', 'nameof($EXPR$)'),
];

const APPLICABLE: readonly string[] = ['any', 'bool', 'enumerable', 'nullable'];
const KEY_RE = /^[\p{L}_][\p{L}\p{N}_]*$/u;

/** Validates user JSON (settings value or import file). Bad entries are dropped; `errors` explains why. */
export function parseUserTemplates(raw: unknown): { items: PostfixTemplate[]; errors: string[] } {
  const items: PostfixTemplate[] = [];
  const errors: string[] = [];
  let value = raw;
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch (e) { return { items, errors: [`Invalid JSON: ${e instanceof Error ? e.message : String(e)}`] }; }
  }
  if (!Array.isArray(value)) return { items, errors: value === undefined || value === null ? [] : ['Expected a JSON array of { key, description, template, applicableWhen? }.'] };
  const seen = new Set<string>();
  value.forEach((v, i) => {
    const o = v as Record<string, unknown> | null;
    const key = typeof o?.key === 'string' ? o.key.trim() : '';
    if (!o || !KEY_RE.test(key)) { errors.push(`#${i + 1}: invalid key “${key}” (letters, digits and _ only).`); return; }
    if (typeof o.template !== 'string' || !o.template.includes('$EXPR$')) { errors.push(`#${i + 1} (${key}): the template must be a string containing $EXPR$.`); return; }
    if (seen.has(key)) { errors.push(`#${i + 1}: duplicate key “${key}”.`); return; }
    seen.add(key);
    const app = typeof o.applicableWhen === 'string' && APPLICABLE.includes(o.applicableWhen) ? (o.applicableWhen as Applicable) : 'any';
    items.push({ key, description: typeof o.description === 'string' ? o.description : '', template: o.template, applicableWhen: app, builtIn: false });
  });
  return { items, errors };
}

export const SAMPLE_USER_TEMPLATES = [{ key: 'ifnull', description: 'if (x is null)', template: 'if ($EXPR$ is null)\n{\n\t$END$\n}', applicableWhen: 'nullable' }];

/** Built-ins minus disabled ones, with user templates overriding built-ins of the same key. */
export function activeTemplates(): PostfixTemplate[] {
  const disabled = new Set(getSetting<string[]>('postfix.disabledBuiltIns'));
  const user = parseUserTemplates(getSetting<unknown>('postfix.userTemplates')).items;
  const userKeys = new Set(user.map((u) => u.key));
  return [...BUILTIN_TEMPLATES.filter((t) => !disabled.has(t.key) && !userKeys.has(t.key)), ...user];
}

/** Plain-text rendering for the settings page (live example) and documentation popups. `|` marks the caret. */
export function renderExample(t: Pick<PostfixTemplate, 'template' | 'special'>, expr: string, len = 'Length'): string {
  if (t.special === 'select') return `«${expr}»`;
  return t.template.replace(/\$([A-Za-z_]\w*)\$/g, (_m, n: string) => (n === 'EXPR' ? expr : n === 'END' ? '|' : n === 'LEN' ? len : n)).replace(/\t/g, '    ');
}
