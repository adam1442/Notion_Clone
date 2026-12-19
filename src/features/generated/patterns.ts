import { normalize } from '@/platform/path';

/**
 * Pure classification of compiler / markup / source-generator output files. No platform access (self-checkable in Node).
 * Sources: WPF markup compile (`obj/<cfg>/<tfm>/**.g.cs`, `*.g.i.cs`), source generators with
 * `EmitCompilerGeneratedFiles` (`obj/**\/generated/**.cs`), SDK-generated `*.AssemblyInfo.cs`, `*.AssemblyAttributes.cs`, `*.GlobalUsings.g.cs`.
 */
export type GeneratedGroup = 'Markup (XAML / Razor)' | 'Source generators' | 'Assembly info' | 'Global usings' | 'Other';
export const GENERATED_GROUPS: readonly GeneratedGroup[] = ['Markup (XAML / Razor)', 'Source generators', 'Global usings', 'Assembly info', 'Other'];

const inObj = (p: string): boolean => /(^|\/)obj\//i.test(p);

/** `forced` classifies files below an explicit `CompilerGeneratedFilesOutputPath` outside `obj` as generator output. */
export function classifyGenerated(path: string, forced?: GeneratedGroup): GeneratedGroup | null {
  const p = normalize(path);
  if (!/\.cs$/i.test(p)) return null;
  if (/\.GlobalUsings\.g\.cs$/i.test(p)) return 'Global usings';
  if (/\.AssemblyInfo\.cs$/i.test(p) || /AssemblyAttributes\.cs$/i.test(p)) return inObj(p) || forced ? 'Assembly info' : null;
  if (inObj(p) && /\/generated\//i.test(p)) return 'Source generators';
  if (/\.g(\.i)?\.cs$/i.test(p)) return inObj(p) ? 'Markup (XAML / Razor)' : 'Other';
  return forced ?? null;
}

export const isGeneratedPath = (path: string): boolean => classifyGenerated(path) !== null;

/** `Foo.g.cs` → `Foo`; `Ns.Type.g.cs` → `Ns.Type`. */
export function generatedBaseName(fileName: string): string {
  return fileName.replace(/\.g\.i\.cs$/i, '').replace(/\.g\.cs$/i, '').replace(/\.cs$/i, '');
}

/** Source markup file referenced by the `#pragma checksum` line of a markup-generated C# file (relative to the generated file). */
export function markupSourceFromText(text: string): string | null {
  const m = /#pragma\s+checksum\s+"([^"]+\.(?:xaml|cshtml|razor|axaml))"/i.exec(text.slice(0, 6000));
  return m ? m[1].replace(/\\/g, '/') : null;
}

/** Does a generated file (by name) plausibly belong to the C# type `cls`? */
export function nameMatchesClass(fileName: string, cls: string): boolean {
  const base = generatedBaseName(fileName);
  return base === cls || base.endsWith(`.${cls}`) || base.startsWith(`${cls}.`) || base.replace(/\.xaml$/i, '') === cls;
}
