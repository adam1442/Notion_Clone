import { ESCAPE_RE } from './ansiStrip';

/** Common `dotnet ef` failures → plain-language guidance with fix buttons (the buttons are wired in the panel). */
export type EfFixId = 'addDesign' | 'installTool' | 'updateTool' | 'pickContext' | 'pickStartup' | 'addProvider' | 'noBuildOff' | 'showSettings';

export interface EfGuidance { id: string; title: string; detail: string; fixes: { id: EfFixId; label: string }[] }

interface Rule { id: string; test: RegExp; title: string; detail: string; fixes: EfGuidance['fixes'] }

const RULES: Rule[] = [
  { id: 'tool-missing', test: /Could not execute because the specified command or file was not found|dotnet-ef.*not (found|recognized)|No executable found matching command "dotnet-ef"/i, title: 'The dotnet-ef tool is not installed', detail: 'Install it as a portable tool (no global state) or into a local tool manifest.', fixes: [{ id: 'installTool', label: 'Install dotnet-ef' }] },
  { id: 'design-missing', test: /Microsoft\.EntityFrameworkCore\.Design/i, title: 'The startup project needs Microsoft.EntityFrameworkCore.Design', detail: 'EF loads your DbContext through the startup project at design time; that project must reference the Design package (PrivateAssets=all is fine).', fixes: [{ id: 'addDesign', label: 'Add Design package to startup project' }, { id: 'pickStartup', label: 'Choose another startup project' }] },
  { id: 'multi-context', test: /More than one DbContext was found|Specify which one to use/i, title: 'More than one DbContext was found', detail: 'Pick the DbContext class in the toolbar.', fixes: [{ id: 'pickContext', label: 'Choose DbContext' }] },
  { id: 'no-context', test: /No DbContext was found/i, title: 'No DbContext was found', detail: 'The DbContext project is wrong, or the context lives in a project the startup project does not reference.', fixes: [{ id: 'pickContext', label: 'Choose DbContext / project' }] },
  { id: 'cannot-create', test: /Unable to create (an object|a 'DbContext')|Unable to resolve service for type|There was an error running the selected code generator/i, title: 'EF could not create the DbContext at design time', detail: 'Use a startup project that registers the context (AddDbContext) or add an IDesignTimeDbContextFactory<TContext> to the DbContext project. For WPF apps a design-time factory is the usual solution.', fixes: [{ id: 'pickStartup', label: 'Choose startup project' }] },
  { id: 'provider', test: /No database provider has been configured|provider.*(not|could not).*(found|loaded)|Unable to find .*provider/i, title: 'No database provider configured', detail: 'Add a provider package (Sqlite, SqlServer, Npgsql …) and call UseSqlite/UseSqlServer in OnConfiguring or AddDbContext.', fixes: [{ id: 'addProvider', label: 'Add a provider package…' }] },
  { id: 'build-failed', test: /Build failed\.|error CS\d+|Build FAILED/i, title: 'The build failed', detail: 'EF builds the startup project first. Fix the compiler errors (see the Build window) — or turn --no-build off if it is on.', fixes: [{ id: 'noBuildOff', label: 'Disable --no-build' }] },
  { id: 'tool-old', test: /The Entity Framework tools version '([\d.]+[^']*)' is older than that of the runtime '([\d.]+[^']*)'/i, title: 'The dotnet-ef tool is older than your EF Core runtime', detail: 'Update the tool to the same major version as Microsoft.EntityFrameworkCore.', fixes: [{ id: 'updateTool', label: 'Update dotnet-ef' }] },
  { id: 'startup-lib', test: /startup project .* (targets|is a) (framework|class library)|does not target a runtime|Startup project .* targets framework '\.NETStandard/i, title: 'The startup project cannot run EF', detail: 'The startup project must be an executable (app/web) targeting a runtime, not a class library or .NET Standard project.', fixes: [{ id: 'pickStartup', label: 'Choose startup project' }] },
  { id: 'nu1202', test: /NU1202|is not compatible with net\d|requires .*SDK/i, title: 'The tool version does not fit the installed .NET SDK', detail: 'Pin an older dotnet-ef version in Settings ▸ Tools ▸ Entity Framework ▸ dotnet-ef version, then install again.', fixes: [{ id: 'showSettings', label: 'Open settings' }] },
];

export function analyzeEfOutput(lines: readonly string[]): EfGuidance[] {
  const text = lines.join('\n').replace(ESCAPE_RE, '');
  const out: EfGuidance[] = [];
  for (const r of RULES) if (r.test.test(text)) out.push({ id: r.id, title: r.title, detail: r.detail, fixes: r.fixes });
  return out;
}
