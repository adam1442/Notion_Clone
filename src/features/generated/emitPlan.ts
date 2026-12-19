import { MsbuildXmlEditor } from '@/features/project/msbuildxml/editor';
import { diffRange } from '@/features/project/msbuildxml/format';

/** Pure csproj edit planning for the “Emit generated files” toggle (format-preserving, via MsbuildXmlEditor). */
export const EMIT = 'EmitCompilerGeneratedFiles';
export const OUT = 'CompilerGeneratedFilesOutputPath';
/** Under obj/ so the SDK's default globs never compile the emitted files twice. */
export const OUT_VALUE = '$(BaseIntermediateOutputPath)Generated';

export interface EmitPlan { ok: boolean; error?: string; changed: boolean; next: string; added: string[]; removed: string[] }

export const readEmitEnabled = (text: string): boolean => new MsbuildXmlEditor(text).getProperty(EMIT)?.trim().toLowerCase() === 'true';

/** Pure: computes the csproj text after enabling / disabling generated-file emission (format-preserving). */
export function planEmit(text: string, enable: boolean): EmitPlan {
  const ed = new MsbuildXmlEditor(text);
  const steps = enable
    ? [ed.setProperty(EMIT, 'true'), ed.getProperty(OUT) ? { ok: true, changed: false } : ed.setProperty(OUT, OUT_VALUE)]
    : [ed.removeProperty(EMIT), ed.getProperty(OUT)?.trim() === OUT_VALUE ? ed.removeProperty(OUT) : { ok: true, changed: false }];
  const bad = steps.find((s) => !s.ok);
  if (bad) return { ok: false, error: bad.error, changed: false, next: text, added: [], removed: [] };
  const d = diffRange(text, ed.text);
  const lines = (s: string): string[] => s.split(/\r?\n/).filter((l) => l.trim());
  return { ok: true, changed: ed.text !== text, next: ed.text, added: d ? lines(d.text) : [], removed: d ? lines(text.slice(d.start, d.end)) : [] };
}


export function runEmitSelfChecks(): { passed: number; failed: string[] } {
  const failed: string[] = [];
  let passed = 0;
  const ok = (n: string, c: boolean): void => { if (c) passed++; else failed.push(n); };
  const src = '\ufeff<Project Sdk="Microsoft.NET.Sdk">\r\n  <!-- keep me -->\r\n  <PropertyGroup>\r\n    <OutputType>WinExe</OutputType>\r\n    <Label>نمونه</Label>\r\n  </PropertyGroup>\r\n</Project>\r\n';
  const on = planEmit(src, true);
  ok('enable ok', on.ok && on.changed && on.next.includes('<EmitCompilerGeneratedFiles>true</EmitCompilerGeneratedFiles>'));
  ok('output path', on.next.includes(`<${OUT}>${OUT_VALUE}</${OUT}>`));
  ok('comment/persian/bom/eol kept', on.next.includes('<!-- keep me -->') && on.next.includes('نمونه') && on.next.startsWith('\ufeff') && !/[^\r]\n/.test(on.next));
  ok('detects enabled', readEmitEnabled(on.next));
  const off = planEmit(on.next, false);
  ok('disable restores original', off.ok && off.next === src);
  ok('idempotent', !planEmit(on.next, true).changed);
  return { passed, failed };
}
