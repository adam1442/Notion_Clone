import type { editor, IDisposable } from 'monaco-editor';
import { useEffect, useRef, useState } from 'react';
import { useSettings } from '@/state/settings.store';
import { buildFontFamily, getEditorSettings } from '../editorSettings';
import { loadMonaco } from '../monaco/loader';
import { SEMANTIC_LEGEND, semanticModifierBits, semanticTypeIndex, type SemanticTokenModifier, type SemanticTokenType } from '../monaco/semanticLegend';
import { themeForApp } from '../monaco/themes';

/** `#/dev/semantic` — proves the semantic-token → theme recipe with a hand-made DocumentSemanticTokensProvider. */
const SOURCE = `using System;

namespace Demo.Semantic;

/// <summary>Plain \`Program.cs\`-like sample. مثال فارسی</summary>
public interface IGreeter { string Greet(string name); }

public enum Mode { Fast, Slow }

public static class Util
{
    public const int Limit = 10;
    public static int Twice(int value) => value * 2;

    [Obsolete]
    public static void OldMethod() { }
}

public class Greeter : IGreeter
{
    private readonly string _prefix = "Hello";
    public string Name { get; set; } = "world";

    public string Greet(string name)
    {
        var message = $"{_prefix}, {name}!";
        Util.OldMethod();
        return message + Util.Twice(Util.Limit);
    }
}
`;

interface Tok { line: number; start: number; length: number; type: SemanticTokenType; mods: SemanticTokenModifier[] }

function scan(text: string): Uint32Array {
  const toks: Tok[] = [];
  const lines = text.split('\n');
  let obsoleteNext = false;
  const add = (line: number, start: number, length: number, type: SemanticTokenType, mods: SemanticTokenModifier[] = []): void => {
    toks.push({ line, start, length, type, mods });
  };
  lines.forEach((l, i) => {
    const isStatic = /\bstatic\b/.test(l);
    let m: RegExpExecArray | null;
    if ((m = /\b(class|interface|enum|record|struct)\s+(\w+)/.exec(l))) {
      const type = m[1] as SemanticTokenType;
      add(i, m.index + m[0].length - m[2].length, m[2].length, type, isStatic ? ['static'] : []);
    }
    if ((m = /^\s*(?:public|private)\s+(?:static\s+)?(?:readonly\s+)?(?:const\s+)?[\w<>]+\s+(\w+)\s*\(/.exec(l))) {
      const idx = l.indexOf(m[1] + '(');
      const mods: SemanticTokenModifier[] = [];
      if (obsoleteNext) mods.push('deprecated');
      if (isStatic) mods.push('static');
      add(i, idx, m[1].length, 'method', mods);
      obsoleteNext = false;
    }
    if (/\[Obsolete\]/.test(l)) obsoleteNext = true;
    if ((m = /\bpublic\s+(?:static\s+)?\w+\s+(\w+)\s*\{/.exec(l))) add(i, l.indexOf(m[1] + ' {'), m[1].length, 'property');
    if ((m = /\bconst\s+\w+\s+(\w+)/.exec(l))) add(i, l.indexOf(m[1]), m[1].length, 'constant', ['static']);
    if ((m = /\breadonly\s+\w+\s+(_\w+)/.exec(l))) add(i, l.indexOf(m[1]), m[1].length, 'field', ['readonly']);
    if ((m = /\bvar\s+(\w+)/.exec(l))) add(i, l.indexOf(m[1], m.index + 4), m[1].length, 'local');
    if ((m = /Greet\(string\s+(\w+)\)/.exec(l))) add(i, l.indexOf(m[1], l.indexOf('(')), m[1].length, 'parameter');
    if ((m = /\{\s*(Fast),\s*(Slow)\s*\}/.exec(l))) {
      add(i, l.indexOf('Fast'), 4, 'enumMember');
      add(i, l.indexOf('Slow'), 4, 'enumMember');
    }
    for (const call of l.matchAll(/\b(Util)\.(OldMethod|Twice|Limit)\b/g)) {
      add(i, call.index!, 4, 'class', ['static']);
      const member = call[2];
      const at = call.index! + 5;
      if (member === 'OldMethod') add(i, at, member.length, 'method', ['deprecated', 'static']);
      else if (member === 'Twice') add(i, at, member.length, 'method', ['static']);
      else add(i, at, member.length, 'constant', ['static']);
    }
  });
  // sort + drop overlaps, then delta-encode
  toks.sort((a, b) => a.line - b.line || a.start - b.start);
  const data: number[] = [];
  let pl = 0;
  let pc = 0;
  let lastEnd = -1;
  let lastLine = -1;
  for (const t of toks) {
    if (t.line === lastLine && t.start < lastEnd) continue;
    data.push(t.line - pl, t.line === pl ? t.start - pc : t.start, t.length, semanticTypeIndex(t.type), semanticModifierBits(t.mods));
    pl = t.line;
    pc = t.start;
    lastLine = t.line;
    lastEnd = t.start + t.length;
  }
  return new Uint32Array(data);
}

export default function SemanticDev() {
  const host = useRef<HTMLDivElement>(null);
  const edRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const [on, setOn] = useState(true);
  const theme = useSettings((s) => s.theme);

  useEffect(() => {
    const disposables: IDisposable[] = [];
    let cancelled = false;
    void loadMonaco().then((monaco) => {
      if (cancelled || !host.current) return;
      const uri = monaco.Uri.parse('file:///dev/semantic/Program.cs');
      const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(SOURCE, 'csharp', uri);
      disposables.push(
        monaco.languages.registerDocumentSemanticTokensProvider('csharp', {
          getLegend: () => SEMANTIC_LEGEND,
          provideDocumentSemanticTokens: (m) => (m.uri.toString() === uri.toString() ? { data: scan(m.getValue()) } : null),
          releaseDocumentSemanticTokens: () => undefined,
        }),
      );
      const ed = monaco.editor.create(host.current, {
        model,
        theme: themeForApp(useSettings.getState().theme),
        fontFamily: buildFontFamily(getEditorSettings()),
        fontSize: 14,
        'semanticHighlighting.enabled': true,
        automaticLayout: true, // dev page only
        minimap: { enabled: false },
      });
      edRef.current = ed;
      disposables.push(ed, model);
    });
    return () => {
      cancelled = true;
      disposables.reverse().forEach((d) => d.dispose());
      edRef.current = null;
    };
  }, []);

  useEffect(() => {
    edRef.current?.updateOptions({ 'semanticHighlighting.enabled': on });
  }, [on]);
  useEffect(() => {
    void loadMonaco().then((m) => m.editor.setTheme(themeForApp(theme)));
  }, [theme]);

  return (
    <div className="dev" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2>Semantic tokens — dev proof</h2>
      <p style={{ color: 'var(--text-2)' }}>
        A hand-made DocumentSemanticTokensProvider feeds the normalized legend. Expected: classes/interfaces/enums teal, methods blue (static italic,
        deprecated struck through), properties/fields/constants/enum members purple, locals/parameters plain.{' '}
        <button onClick={() => setOn((v) => !v)}>Semantic highlighting: {on ? 'ON' : 'OFF'}</button>{' '}
        <button onClick={() => useSettings.getState().setTheme(theme === 'dark' ? 'light' : 'dark')}>Toggle theme</button>{' '}
        <a href="#/">Back to IDE</a>
      </p>
      <div ref={host} style={{ flex: 1, minHeight: 420, border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }} />
    </div>
  );
}
