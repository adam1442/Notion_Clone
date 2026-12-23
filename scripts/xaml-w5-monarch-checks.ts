// W5 WP-A.2: the C# Monarch grammar compiles and its C# 14/15 contextual-keyword rules fire only where they look like keywords.
import { compile } from 'monaco-editor/editor/standalone/common/monarch/monarchCompile.js';
import { csharpMonarch } from '@/features/editor/languages/csharp';
import { eq, finish, ok, t } from './w5-kit';

const lang = compile('csharp', csharpMonarch as never) as { tokenizer: Record<string, { regex: RegExp; action: unknown }[]> };
const root = lang.tokenizer.root;
/** Returns the first root rule (in order) that matches at the start of `s`, with its action's token. */
function firstToken(s: string): string {
  for (const rule of root) {
    const m = rule.regex.exec(s);
    if (m && m.index === 0 && m[0].length > 0) {
      const a = rule.action as unknown;
      const tokOf = (x: unknown): string => (typeof x === 'string' ? x : ((x as { token?: string }).token ?? 'cases'));
      if (typeof a === 'string') return a;
      const g = (a as { group?: unknown[] }).group;
      if (g) return `group:${g.map(tokOf).join('|')}`;
      return tokOf(a);
    }
  }
  return 'none';
}
t('monarch', 'grammar compiles', () => ok(root.length > 10, 'root rules'));
t('monarch', 'union declaration is a keyword', () => eq(firstToken('union Pet(Cat, Dog);'), 'keyword'));
t('monarch', 'generic union declaration is a keyword', () => eq(firstToken('union Result<T>(T, Error);'), 'keyword'));
t('monarch', 'union identifier is not a keyword', () => ok(firstToken('union = 3;') !== 'keyword', 'identifier'));
t('monarch', 'union member access stays identifier', () => ok(firstToken('union.Value') !== 'keyword', 'identifier'));
t('monarch', 'closed class is a keyword', () => eq(firstToken('closed class Shape {}'), 'keyword'));
t('monarch', 'closed abstract is a keyword', () => eq(firstToken('closed abstract class X {}'), 'keyword'));
t('monarch', 'closed variable is not a keyword', () => ok(firstToken('closed = true;') !== 'keyword', 'identifier'));
t('monarch', 'closed as a type name before identifier stays', () => ok(firstToken('closed value;') !== 'keyword', 'identifier'));
t('monarch', 'extension block is a keyword', () => eq(firstToken('extension(string s) {'), 'keyword'));
t('monarch', 'generic extension block with where', () => eq(firstToken('extension<T>(List<T> l) where T : class {'), 'keyword'));
t('monarch', 'extension block header at end of line', () => eq(firstToken('extension(string s)'), 'keyword'));
t('monarch', 'extension call is a method', () => eq(firstToken('extension(x);'), 'cases'));
t('monarch', 'with( first in a collection expression', () => ok(firstToken('[with(capacity: 4), 1]').startsWith('group:delimiter.square||keyword'), 'group'));
t('monarch', 'plain bracket is untouched', () => ok(firstToken('[1, 2]') !== 'none' && !firstToken('[1, 2]').startsWith('group'), 'bracket'));
t('monarch', 'field keyword in accessor still works', () => eq(firstToken('field = value'), 'keyword'));
finish('W5 monarch');
