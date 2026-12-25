import { describe, expect, it } from 'vitest';
import { closingParenColumn, renderSuffix } from './acceptance';
import { planFinish } from './completionPlan';
import { contextAt } from './csScan';
import { intel } from './settings';

const plan = (code: string, cls: 'callable' | 'type' = 'callable') => {
  const text = `void M() {\n${code}`;
  return planFinish({ cls, name: 'X', genericHint: false, info: null, typeParams: [], ctx: contextAt(text, text.length), after: '', settings: intel() });
};

describe('provisional completion finishing (no signature yet)', () => {
  it('adds parentheses to a call before the server resolves it', () => {
    expect(plan('Console.')).toEqual({ suffix: '($0)', insideParens: true });
  });
  it('handles fully qualified constructors', () => {
    expect(plan('var sb = new System.Text.', 'type')?.suffix).toBe('($0)');
  });
  it('renders the text and caret of a suffix', () => {
    expect(renderSuffix('($0)')).toEqual({ text: '()', caret: 1 });
    expect(renderSuffix('()$0;')).toEqual({ text: '();', caret: 2 });
    expect(renderSuffix('<$1>($0)')).toEqual({ text: '<>()', caret: 1 });
  });
  it('finds the closing parenthesis past nested calls and strings', () => {
    const line = 'X(")", f(1))';
    expect(closingParenColumn(line, 1)).toBe(line.length);
    expect(closingParenColumn('X("abc', 1)).toBe(0);
  });
});
