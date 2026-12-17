import { EditorService } from '@/features/editor/service/EditorService';
import { LspService, type LspSymbol } from '@/features/lsp/service';
import { notify } from '@/state/notifications.store';

/** Built-in "Generate" templates (used when the server offers no generate actions). They rely on documentSymbols + the declaration text. */
export interface Member { name: string; type: string; isField: boolean }
export interface Generator { id: string; title: string; build(cls: string, members: Member[], indent: string): string }

const TYPE_RE = (name: string): RegExp => new RegExp(`([\\p{L}_][\\p{L}\\p{N}_<>\\[\\],.?]*(?:\\s*<[^>]*>)?)\\s+${name}\\b`, 'u');
const cap = (s: string): string => s.replace(/^_+/, '').replace(/^./, (c) => c.toUpperCase());
const low = (s: string): string => s.replace(/^_+/, '').replace(/^./, (c) => c.toLowerCase());

export const GENERATORS: Generator[] = [
  { id: 'ctor', title: 'Constructor', build: (c, m, i) => `${i}public ${c}(${m.map((x) => `${x.type} ${low(x.name)}`).join(', ')})\n${i}{\n${m.map((x) => `${i}    ${x.isField && !x.name.startsWith('_') ? 'this.' : ''}${x.name}${x.name.startsWith('_') || !x.isField ? '' : ''} = ${low(x.name)};`).join('\n')}\n${i}}\n` },
  { id: 'props', title: 'Properties from fields', build: (_c, m, i) => m.filter((x) => x.isField).map((x) => `${i}public ${x.type} ${cap(x.name)} { get => ${x.name}; set => ${x.name} = value; }\n`).join('') },
  { id: 'equals', title: 'Equals and GetHashCode', build: (c, m, i) => `${i}public override bool Equals(object? obj) => obj is ${c} other${m.map((x) => ` && Equals(${x.name}, other.${x.name})`).join('')};\n\n${i}public override int GetHashCode() => HashCode.Combine(${m.map((x) => x.name).join(', ') || '0'});\n` },
  { id: 'tostring', title: 'ToString', build: (c, m, i) => `${i}public override string ToString() => $"${c} { ${m.map((x) => `${cap(x.name)} = {${x.name}}`).join(', ')} }";\n`.replace('{ ', '{{ ').replace(' }";', ' }}";') },
];

export interface ClassCtx { cls: LspSymbol; members: Member[]; indent: string; insertLine: number; path: string }

export async function classAtCaret(): Promise<ClassCtx | null> {
  const ed = EditorService.activeEditor;
  const path = EditorService.activePath;
  const pos = ed?.getPosition();
  const model = ed?.getModel();
  if (!ed || !path || !pos || !model) return null;
  const syms = await LspService.documentSymbols(path);
  let found: LspSymbol | null = null;
  const walk = (list: LspSymbol[]): void => {
    for (const s of list) {
      if ([5, 23].includes(s.kind) && s.startLine <= pos.lineNumber && s.endLine >= pos.lineNumber) found = s;
      walk(s.children);
    }
  };
  walk(syms);
  const cls = found as LspSymbol | null;
  if (!cls) return null;
  const members: Member[] = [];
  for (const c of cls.children) {
    if (c.kind !== 8 && c.kind !== 7) continue;
    const text = model.getLineContent(c.nameLine);
    const mt = TYPE_RE(c.name).exec(text.slice(0, c.nameColumn + c.name.length - 1));
    const before = text.slice(0, c.nameColumn - 1).trim().split(/\s+/);
    if (/\b(const|static)\b/.test(text.slice(0, c.nameColumn))) continue;
    members.push({ name: c.name, type: mt?.[1] ?? before[before.length - 1] ?? 'object', isField: c.kind === 8 });
  }
  const declIndent = /^\s*/.exec(model.getLineContent(cls.startLine))?.[0] ?? '';
  return { cls, members, indent: `${declIndent}    `, insertLine: cls.endLine, path };
}

export async function runGenerator(g: Generator): Promise<void> {
  const ctx = await classAtCaret();
  const ed = EditorService.activeEditor;
  if (!ctx || !ed) return void notify({ kind: 'info', title: 'Generate', message: 'Place the caret inside a class or struct.', timeoutMs: 3000 });
  const text = `\n${g.build(ctx.cls.name, ctx.members, ctx.indent)}`;
  ed.executeEdits('kk.generate', [{ range: { startLineNumber: ctx.insertLine, startColumn: 1, endLineNumber: ctx.insertLine, endColumn: 1 }, text }]);
  ed.focus();
}
