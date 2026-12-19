export type ScratchKind = 'program' | 'class' | 'json' | 'xml' | 'xaml' | 'markdown' | 'text';

export interface KindInfo { kind: ScratchKind; label: string; ext: string; template: string; runnable: boolean }

const PROGRAM = `// Runnable scratch program (top-level statements). Run: Ctrl+Shift+F10.
// NuGet packages / SDK properties (also understood by "dotnet run file.cs"):
//   #:package Newtonsoft.Json@13.0.3
//   #:property LangVersion=latest
using System.Linq;

var numbers = Enumerable.Range(1, 5).Select(n => n * n);
Console.WriteLine(string.Join(", ", numbers));
Console.WriteLine("سلام دنیا"); // Persian output works (UTF-8 console is set up for you)
`;

export const KINDS: KindInfo[] = [
  { kind: 'program', label: 'C# Program (runnable)', ext: 'cs', runnable: true, template: PROGRAM },
  { kind: 'class', label: 'C# Class', ext: 'cs', runnable: false, template: 'namespace Scratch;\n\npublic class Scratch\n{\n}\n' },
  { kind: 'json', label: 'JSON', ext: 'json', runnable: false, template: '{\n  \n}\n' },
  { kind: 'xml', label: 'XML', ext: 'xml', runnable: false, template: '<?xml version="1.0" encoding="utf-8"?>\n<root>\n</root>\n' },
  { kind: 'xaml', label: 'XAML', ext: 'xaml', runnable: false, template: '<Grid xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"\n      xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml">\n    \n</Grid>\n' },
  { kind: 'markdown', label: 'Markdown', ext: 'md', runnable: false, template: '# Notes\n\n' },
  { kind: 'text', label: 'Plain Text', ext: 'txt', runnable: false, template: '' },
];

export const kindInfo = (k: ScratchKind): KindInfo => KINDS.find((x) => x.kind === k) ?? KINDS[6];

/** Guess the kind from a file name (files dropped into the folder by hand). */
export function kindOfName(name: string): ScratchKind {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'cs') return 'program';
  return KINDS.find((k) => k.ext === ext)?.kind ?? 'text';
}

export const HEADER_SNIPPET = '#:package Newtonsoft.Json@13.0.3\n#:property LangVersion=latest\nusing System.Linq;\n';

export interface ScratchDirectives { packages: { id: string; version: string }[]; properties: [string, string][]; sdk?: string }

/** `#:package Id@Version`, `#:property Name=Value`, `#:sdk Name`, also in the `//#:package` comment form. */
export function parseDirectives(source: string): ScratchDirectives {
  const d: ScratchDirectives = { packages: [], properties: [] };
  for (const line of source.split(/\r?\n/)) {
    const m = /^\s*(?:\/\/\s*)?#:(package|property|sdk)\s+(.+?)\s*$/.exec(line);
    if (!m) { if (/^\s*(using|namespace|class|var|public|internal|static|[A-Za-z_]\w*\s*[(=.])/.test(line) && !/^\s*\/\//.test(line)) break; continue; }
    if (m[1] === 'package') { const [id, version = '*'] = m[2].split('@'); if (id) d.packages.push({ id: id.trim(), version: version.trim() || '*' }); }
    else if (m[1] === 'property') { const i = m[2].indexOf('='); if (i > 0) d.properties.push([m[2].slice(0, i).trim(), m[2].slice(i + 1).trim()]); }
    else d.sdk = m[2].trim();
  }
  return d;
}

/** Real `#:` directives are rejected by a normal project build — comment them out for strategy A. */
export const stripDirectives = (source: string): string => source.replace(/^(\s*)#:(package|property|sdk)\b/gm, '$1//#:$2');

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
export function buildCsproj(tfm: string, d: ScratchDirectives, lowMemory: boolean): string {
  const props = d.properties.filter(([k]) => /^\w+$/.test(k)).map(([k, v]) => `    <${k}>${esc(v)}</${k}>`).join('\n');
  const refs = d.packages.filter((p) => /^[\w.\-]+$/.test(p.id)).map((p) => `    <PackageReference Include="${esc(p.id)}" Version="${esc(p.version)}" />`).join('\n');
  return `<Project Sdk="${esc(d.sdk ?? 'Microsoft.NET.Sdk')}">\n  <PropertyGroup>\n    <OutputType>Exe</OutputType>\n    <TargetFramework>${esc(tfm)}</TargetFramework>\n    <ImplicitUsings>enable</ImplicitUsings>\n    <Nullable>enable</Nullable>\n    <LangVersion>latest</LangVersion>\n    <InvariantGlobalization>true</InvariantGlobalization>\n    <SatelliteResourceLanguages>en</SatelliteResourceLanguages>\n${lowMemory ? '    <UseSharedCompilation>false</UseSharedCompilation>\n' : ''}${props}\n  </PropertyGroup>\n  <ItemGroup>\n${refs}\n  </ItemGroup>\n</Project>\n`;
}

export const UTF8_INIT = `internal static class __KkScratchInit\n{\n    [System.Runtime.CompilerServices.ModuleInitializer]\n    internal static void Init()\n    {\n        try { System.Console.OutputEncoding = System.Text.Encoding.UTF8; System.Console.InputEncoding = System.Text.Encoding.UTF8; } catch { }\n    }\n}\n`;

export interface ScratchDiagnostic { line?: number; column?: number; severity: 'error' | 'warning'; code: string; message: string; file?: string }
const MSB = /^(.*?)\((\d+)(?:,(\d+))?\):\s*(error|warning)\s+([A-Za-z]+\d+):\s*(.*?)(?:\s+\[[^\]]+\])?\s*$/;
const NU = /\b(error|warning)\s+(NU\d+):\s*(.*)$/;
export function parseDiagnostic(line: string): ScratchDiagnostic | null {
  const m = MSB.exec(line);
  if (m) return { file: m[1], line: Number(m[2]), column: m[3] ? Number(m[3]) : undefined, severity: m[4] as 'error' | 'warning', code: m[5], message: m[6] };
  const n = NU.exec(line);
  return n ? { severity: n[1] as 'error' | 'warning', code: n[2], message: n[3].replace(/\s+\[[^\]]+\]\s*$/, '') } : null;
}
