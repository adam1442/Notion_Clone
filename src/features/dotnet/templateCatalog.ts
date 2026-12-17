/** Built-in `dotnet new` template catalog (consumed by agent 8's New Project dialog) + best-effort `dotnet new list` parser. */
export type TemplateKind = 'project' | 'solution' | 'file';

export interface DotnetTemplate {
  shortName: string;
  name: string;
  language: 'C#' | 'F#' | 'VB' | '';
  kind: TemplateKind;
  category: string;
  description: string;
  /** Accepts `-f <tfm>`. */
  framework: boolean;
  /** Extra `dotnet new` options worth surfacing in a UI (name → description). */
  options?: Record<string, string>;
  /** True for entries discovered from the real CLI that are not in the built-in list. */
  discovered?: boolean;
}

const P = (shortName: string, name: string, category: string, description: string, o: Partial<DotnetTemplate> = {}): DotnetTemplate => ({ shortName, name, language: 'C#', kind: 'project', category, description, framework: true, ...o });

export const BUILTIN_TEMPLATES: readonly DotnetTemplate[] = [
  P('console', 'Console App', 'Console', 'A project for creating a command-line application.', { options: { '--use-program-main': 'Use Program.Main instead of top-level statements', '--aot': 'Enable native AOT publish' } }),
  P('classlib', 'Class Library', 'Library', 'A project for creating a class library that targets .NET or .NET Standard.'),
  P('web', 'ASP.NET Core Empty', 'Web', 'An empty project template for creating an ASP.NET Core application.'),
  P('webapi', 'ASP.NET Core Web API', 'Web', 'A project template for creating a RESTful Web API using ASP.NET Core controllers or minimal APIs.', { options: { '--use-controllers': 'Use controllers instead of minimal APIs', '--auth': 'Authentication type' } }),
  P('mvc', 'ASP.NET Core Web App (MVC)', 'Web', 'A project template for creating an ASP.NET Core application with example ASP.NET Core MVC Views and Controllers.'),
  P('razor', 'ASP.NET Core Web App (Razor Pages)', 'Web', 'A project template for creating an ASP.NET Core application with example ASP.NET Core Razor Pages content.'),
  P('blazor', 'Blazor Web App', 'Web', 'A project template for creating a Blazor web app that supports both server-side rendering and client interactivity.', { options: { '--interactivity': 'None | Server | WebAssembly | Auto' } }),
  P('blazorwasm', 'Blazor WebAssembly Standalone App', 'Web', 'A project template for creating a Blazor app that runs on WebAssembly.'),
  P('worker', 'Worker Service', 'Service', 'An empty project template for creating a worker service.'),
  P('xunit', 'xUnit Test Project', 'Test', 'A project that contains xUnit.net tests.'),
  P('nunit', 'NUnit 3 Test Project', 'Test', 'A project that contains NUnit tests.'),
  P('mstest', 'MSTest Test Project', 'Test', 'A project that contains MSTest tests.'),
  P('wpf', 'WPF Application', 'Desktop', 'A project for creating a Windows Presentation Foundation application (Windows only).'),
  P('winforms', 'Windows Forms App', 'Desktop', 'A project for creating a Windows Forms application (Windows only).'),
  P('sln', 'Solution File', 'Solution', 'Create an empty .sln solution file.', { kind: 'solution', language: '', framework: false }),
  P('slnx', 'Solution File (XML)', 'Solution', 'Create an empty .slnx solution file.', { kind: 'solution', language: '', framework: false }),
  P('gitignore', '.gitignore file', 'Config', 'Create a .gitignore file for .NET projects.', { kind: 'file', language: '', framework: false }),
  P('editorconfig', 'EditorConfig file', 'Config', 'Create an .editorconfig file for configuring code style preferences.', { kind: 'file', language: '', framework: false }),
  P('globaljson', 'global.json file', 'Config', 'Create a global.json file that pins the SDK version.', { kind: 'file', language: '', framework: false, options: { '--sdk-version': 'SDK version', '--roll-forward': 'Roll-forward policy' } }),
  P('nugetconfig', 'NuGet Config', 'Config', 'Create a nuget.config file.', { kind: 'file', language: '', framework: false }),
];

/**
 * Best-effort parser for the table printed by `dotnet new list`:
 * ```
 * Template Name        Short Name   Language    Tags
 * -------------------  -----------  ----------  ----------------
 * Console App          console      [C#],F#,VB  Common/Console
 * ```
 * Column boundaries come from the dashed separator line, so names with spaces work.
 */
export function parseDotnetNewList(text: string): DotnetTemplate[] {
  const lines = text.split(/\r?\n/);
  const sep = lines.findIndex((l) => /^-{2,}(\s+-{2,})+\s*$/.test(l.trim()) || /^-{3,}(\s{1,3}-{3,})+/.test(l.trim()));
  if (sep < 1) return [];
  const sepLine = lines[sep];
  const cols: { start: number; end: number }[] = [];
  const re = /-+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sepLine))) cols.push({ start: m.index, end: m.index + m[0].length });
  if (cols.length < 3) return [];
  const cell = (line: string, i: number): string => line.slice(cols[i].start, i === cols.length - 1 ? undefined : cols[i + 1].start).trim();
  const out: DotnetTemplate[] = [];
  for (const line of lines.slice(sep + 1)) {
    if (!line.trim()) continue;
    const name = cell(line, 0);
    const shorts = cell(line, 1).split(',').map((s) => s.trim()).filter(Boolean);
    if (!name || !shorts.length) continue;
    const langCell = cols.length > 3 ? cell(line, 2) : '';
    const lang = /\[?C#\]?/.test(langCell) ? 'C#' : /F#/.test(langCell) ? 'F#' : /VB/.test(langCell) ? 'VB' : '';
    const tags = cell(line, cols.length - 1);
    const kind: TemplateKind = /solution/i.test(tags) ? 'solution' : /config|item/i.test(tags) ? 'file' : 'project';
    out.push({ shortName: shorts[0], name, language: lang, kind, category: tags.split('/')[0] || 'Other', description: name, framework: kind === 'project', discovered: true });
  }
  return out;
}

/** Built-in entries first (curated descriptions); CLI-only templates are appended and flagged `discovered`. */
export function mergeTemplates(builtin: readonly DotnetTemplate[], discovered: readonly DotnetTemplate[]): DotnetTemplate[] {
  const known = new Set(builtin.map((t) => t.shortName));
  return [...builtin, ...discovered.filter((t) => !known.has(t.shortName))];
}
