import { applyTextEdits } from '@/features/lsp/applyWorkspaceEdit';
import { conversionSelfTest } from '@/features/lsp/adapters/convert';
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

export async function runAllSelfTests(): Promise<TestGroup[]> {
  return [
    { group: 'JSON-RPC core (loopback)', results: await runJsonRpcSelfTest() },
    { group: 'Position / range conversions (Persian, emoji)', results: conversionSelfTest() },
    { group: 'WorkspaceEdit text application', results: textEditTests() },
  ];
}
