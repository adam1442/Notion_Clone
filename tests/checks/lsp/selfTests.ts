import { loadMonaco } from '@/features/editor/monaco/loader';
import { applyTextEdits } from '@/features/lsp/applyWorkspaceEdit';
import { conversionSelfTest } from '@/features/lsp/adapters/convert';
import { contentChangesFor } from '@/features/lsp/DocumentSync';
import { baseTypeNames } from '@/features/lsp/demo/demoAnalysis';
import { applyChange } from '@/features/lsp/demo/demoText';
import { runJsonRpcSelfTest, type SelfTestResult } from './rpc/selfTest';

export interface TestGroup {
  group: string;
  results: SelfTestResult[];
}

function textEditTests(): SelfTestResult[] {
  const out: SelfTestResult[] = [];
  const t = (name: string, fn: () => boolean | string): void => {
    try {
      const r = fn();
      out.push({ name, ok: r === true, detail: r === true ? undefined : String(r) });
    } catch (e) {
      out.push({ name, ok: false, detail: String(e) });
    }
  };
  const rng = (l1: number, c1: number, l2: number, c2: number) => ({ start: { line: l1, character: c1 }, end: { line: l2, character: c2 } });
  t('rename Persian identifier (UTF-16)', () => {
    const src = 'class مشتری { مشتری() {} }\n';
    const out = applyTextEdits(src, [{ range: rng(0, 6, 0, 11), newText: 'client' }, { range: rng(0, 14, 0, 19), newText: 'client' }]);
    return out === 'class client { client() {} }\n' || out;
  });
  t('edit after an emoji', () => {
    const src = 'var s = "😀x";\n';
    const i = src.indexOf('x');
    return applyTextEdits(src, [{ range: rng(0, i, 0, i + 1), newText: 'y' }]) === 'var s = "😀y";\n';
  });
  t('CRLF files keep CRLF for inserted newlines', () => applyTextEdits('a\r\nb\r\n', [{ range: rng(1, 0, 1, 0), newText: 'x\n' }]) === 'a\r\nx\nb\r\n'.replace('x\n', 'x\r\n'));
  t('overlapping edits are rejected', () => {
    try {
      applyTextEdits('abcdef', [{ range: rng(0, 0, 0, 4), newText: '' }, { range: rng(0, 2, 0, 5), newText: '' }]);
      return 'accepted';
    } catch {
      return true;
    }
  });
  t('inserts at the same position keep order', () => applyTextEdits('x', [{ range: rng(0, 0, 0, 0), newText: 'a' }, { range: rng(0, 0, 0, 0), newText: 'b' }]) === 'abx');
  return out;
}

async function syncOrderTests(): Promise<SelfTestResult[]> {
  const monaco = await loadMonaco();
  const out: SelfTestResult[] = [];
  const run = (name: string, initial: string, edits: { r: [number, number, number, number]; text: string }[], kind = 2): void => {
    const model = monaco.editor.createModel(initial, 'plaintext', monaco.Uri.parse(`inmemory://lsp-selftest/${Math.random().toString(36).slice(2)}.cs`));
    let server = model.getValue();
    const sub = model.onDidChangeContent((e) => {
      for (const c of contentChangesFor(model, e, kind)) server = applyChange(server, c as { range?: never; text: string });
    });
    try {
      model.applyEdits(edits.map((e) => ({ range: new monaco.Range(...e.r), text: e.text })));
      out.push({ name, ok: server === model.getValue(), detail: server === model.getValue() ? undefined : `server=${JSON.stringify(server)}` });
    } finally {
      sub.dispose();
      model.dispose();
    }
  };
  const doc = 'using System;\nvar نام = "😀 سلام";\nint x = 1;\nint y = 2;\n';
  run('multi-cursor insert on 3 lines', doc, [{ r: [1, 1, 1, 1], text: '// ' }, { r: [3, 1, 3, 1], text: '// ' }, { r: [4, 1, 4, 1], text: '// ' }]);
  run('multi-cursor replace + insert (Persian/emoji)', doc, [{ r: [2, 5, 2, 8], text: 'اسم‌کامل' }, { r: [2, 12, 2, 14], text: '' }, { r: [3, 9, 3, 10], text: '42\n' }]);
  run('several edits on one line', 'abcdefghij', [{ r: [1, 1, 1, 2], text: 'X' }, { r: [1, 4, 1, 6], text: '' }, { r: [1, 9, 1, 9], text: '__' }]);
  run('multi-line delete + insert', doc, [{ r: [1, 5, 2, 3], text: '' }, { r: [4, 1, 4, 5], text: 'long z' }]);
  run('full-sync fallback (syncKind 1)', doc, [{ r: [2, 1, 2, 4], text: 'let' }], 1);
  return out;
}

function hierarchyTests(): SelfTestResult[] {
  const cases: [string, string, string, string[]][] = [
    ['plain base + interface', 'public class Circle : Shape, IDisposable', 'Circle', ['Shape', 'IDisposable']],
    ['generic arguments are stripped', 'public sealed class Repo<T> : Base<T>, IRepo<T> where T : class, new()', 'Repo', ['Base', 'IRepo']],
    ['namespaced base keeps last segment', 'class A : System.Collections.Generic.List<int>', 'A', ['List']],
    ['record primary constructor', 'public record Person(string Name, int Age) : Entity', 'Person', ['Entity']],
    ['no base list', 'public interface IShape', 'IShape', []],
    ['Persian identifiers', 'class شکل‌دایره : شکل', 'شکل‌دایره', ['شکل']],
  ];
  return cases.map(([name, header, type, want]) => {
    const got = baseTypeNames(header, type);
    const ok = JSON.stringify(got) === JSON.stringify(want);
    return { name: `baseTypeNames: ${name}`, ok, detail: ok ? undefined : `got ${JSON.stringify(got)}` };
  });
}

export async function runAllSelfTests(): Promise<TestGroup[]> {
  return [
    { group: 'JSON-RPC core (loopback)', results: await runJsonRpcSelfTest() },
    { group: 'Position / range conversions (Persian, emoji)', results: conversionSelfTest() },
    { group: 'WorkspaceEdit text application', results: textEditTests() },
    { group: 'Document sync change ordering (Monaco models)', results: await syncOrderTests() },
    { group: 'Type hierarchy (demo server base-list parsing)', results: hierarchyTests() },
  ];
}
