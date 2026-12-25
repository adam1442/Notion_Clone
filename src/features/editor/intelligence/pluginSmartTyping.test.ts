// Smart typing as plugin languages get it: completion finishing from `detail`, and the GLSL `void` semicolon.
import type * as M from 'monaco-editor';
import { describe, expect, it } from 'vitest';
import { terminateVoidCalls } from '@/plugins/builtin/glsl/editor/providers';
import { callFinisher } from './pluginFinish';
import { registerSmartTyping } from './profiles';

const model = (text: string, language: string): M.editor.ITextModel => ({
  getLanguageId: () => language,
  getValue: () => text,
  getValueLength: () => text.length,
  getOffsetAt: () => text.indexOf('|'),
  getLineContent: () => '',
}) as unknown as M.editor.ITextModel;

const finish = (language: string, detail: string, kind = 'function'): unknown => {
  const src = 'void main() {\n  |';
  const run = callFinisher(model(src, language), { lineNumber: 2, column: 3 }, { startLineNumber: 2, startColumn: 3 });
  return run({ label: 'go', kind, detail }, { insertText: 'go' } as M.languages.CompletionItem).insertText;
};

describe('plugin language smart typing', () => {
  it('finishes plain function items only while a profile is registered', () => {
    expect(finish('my-lang', 'void go(int a)')).toBe('go');
    const reg = registerSmartTyping('my-lang', {});
    expect(finish('my-lang', 'void go(int a)')).toBe('go($0);');
    expect(finish('my-lang', 'void go()')).toBe('go();$0');
    expect(finish('my-lang', 'float go()')).toBe('go()$0');
    expect(finish('my-lang', 'int go', 'variable')).toBe('go');
    reg.dispose();
    expect(finish('my-lang', 'void go()')).toBe('go');
  });

  it('terminates GLSL void calls that are whole statements', () => {
    const items = (detail: string): M.languages.CompletionItem[] => [{ detail, insertText: 'f(${1:a})', command: { id: 'x', title: 'x' } } as M.languages.CompletionItem];
    const run = (text: string, detail: string): string => {
      const list = items(detail);
      terminateVoidCalls(list, text, text.length, '');
      return list[0].insertText;
    };
    expect(run('void main() {\n  ', 'void f(int a)')).toBe('f(${1:a});$0');
    expect(run('void main() {\n  ', 'float f(int a)')).toBe('f(${1:a})');
    expect(run('void main() {\n  float x = ', 'void f(int a)')).toBe('f(${1:a})');
  });
});
