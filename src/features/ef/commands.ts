/**
 * Pure `dotnet ef` argument builders and output parsers (no platform access → self-checkable in Node).
 * Option names follow the documented EF Core CLI (https://learn.microsoft.com/ef/core/cli/dotnet): ⏭ the exact set accepted by the
 * installed tool version is verified at runtime where it matters (`--json` support is probed with `--help`).
 */
export interface EfTarget {
  project: string;
  startup: string;
  context?: string;
  framework?: string;
  configuration?: string;
  noBuild: boolean;
  verbose: boolean;
  extra: string[];
}

export interface EfCommand {
  label: string;
  args: string[];
  /** Writes files (migrations / snapshot / script) → Local History snapshot + list refresh. */
  modifies: boolean;
  /** Indexes of arguments to hide when the command line is logged (connection strings). */
  secretAt?: number[];
}

export function common(t: EfTarget): string[] {
  const a = ['--project', t.project, '--startup-project', t.startup];
  if (t.context) a.push('--context', t.context);
  if (t.framework) a.push('--framework', t.framework);
  if (t.configuration) a.push('--configuration', t.configuration);
  if (t.noBuild) a.push('--no-build');
  if (t.verbose) a.push('--verbose');
  return [...a, ...t.extra];
}

const withConn = (args: string[], conn: string | undefined): { args: string[]; secretAt: number[] } => (conn ? { args: [...args, '--connection', conn], secretAt: [args.length + 1] } : { args, secretAt: [] });

export const MIGRATION_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const validateMigrationName = (n: string): string | null => (!n.trim() ? 'Enter a name.' : !MIGRATION_NAME.test(n) ? 'Use letters, digits and underscores; do not start with a digit.' : n.length > 120 ? 'Too long.' : null);

export const ef = {
  list: (t: EfTarget, json: boolean): EfCommand => ({ label: 'migrations list', args: ['migrations', 'list', ...common(t), ...(json ? ['--json'] : [])], modifies: false }),
  add: (t: EfTarget, name: string, o: { outputDir?: string; namespace?: string }): EfCommand => ({ label: `migrations add ${name}`, args: ['migrations', 'add', name, ...(o.outputDir ? ['--output-dir', o.outputDir] : []), ...(o.namespace ? ['--namespace', o.namespace] : []), ...common(t)], modifies: true }),
  remove: (t: EfTarget, force: boolean): EfCommand => ({ label: 'migrations remove', args: ['migrations', 'remove', ...(force ? ['--force'] : []), ...common(t)], modifies: true }),
  update: (t: EfTarget, target?: string, connection?: string): EfCommand => {
    const c = withConn(['database', 'update', ...(target ? [target] : []), ...common(t)], connection);
    return { label: `database update${target ? ' ' + target : ''}`, args: c.args, modifies: false, secretAt: c.secretAt };
  },
  script: (t: EfTarget, o: { from?: string; to?: string; idempotent: boolean; output?: string; noTransactions?: boolean }): EfCommand => ({
    label: 'migrations script',
    args: ['migrations', 'script', ...(o.from || o.to ? [o.from || '0'] : []), ...(o.to ? [o.to] : []), ...(o.idempotent ? ['--idempotent'] : []), ...(o.noTransactions ? ['--no-transactions'] : []), ...(o.output ? ['--output', o.output] : []), ...common(t)],
    modifies: false,
  }),
  drop: (t: EfTarget, connection?: string): EfCommand => {
    const c = withConn(['database', 'drop', '--force', ...common(t)], connection);
    return { label: 'database drop', args: c.args, modifies: false, secretAt: c.secretAt };
  },
  info: (t: EfTarget): EfCommand => ({ label: 'dbcontext info', args: ['dbcontext', 'info', ...common(t)], modifies: false }),
  listContexts: (t: EfTarget): EfCommand => ({ label: 'dbcontext list', args: ['dbcontext', 'list', ...common({ ...t, context: undefined })], modifies: false }),
  optimize: (t: EfTarget, o: { outputDir?: string; namespace?: string }): EfCommand => ({ label: 'dbcontext optimize', args: ['dbcontext', 'optimize', ...(o.outputDir ? ['--output-dir', o.outputDir] : []), ...(o.namespace ? ['--namespace', o.namespace] : []), ...common(t)], modifies: true }),
  bundle: (t: EfTarget, o: { output?: string; selfContained: boolean }): EfCommand => ({ label: 'migrations bundle', args: ['migrations', 'bundle', '--force', ...(o.selfContained ? ['--self-contained'] : []), ...(o.output ? ['--output', o.output] : []), ...common(t)], modifies: false }),
  scaffold: (t: EfTarget, o: { connection: string; provider: string; tables: string[]; outputDir?: string; contextName?: string; dataAnnotations: boolean; noPluralize: boolean; noOnConfiguring: boolean; force: boolean }): EfCommand => ({
    label: `dbcontext scaffold (${o.provider})`,
    args: ['dbcontext', 'scaffold', o.connection, o.provider, ...o.tables.flatMap((x) => ['--table', x]), ...(o.outputDir ? ['--output-dir', o.outputDir] : []), ...(o.contextName ? ['--context', o.contextName] : []),
      ...(o.dataAnnotations ? ['--data-annotations'] : []), ...(o.noPluralize ? ['--no-pluralize'] : []), ...(o.noOnConfiguring ? ['--no-onconfiguring'] : []), ...(o.force ? ['--force'] : []),
      '--project', t.project, '--startup-project', t.startup, ...(t.framework ? ['--framework', t.framework] : []), ...(t.configuration ? ['--configuration', t.configuration] : []), ...(t.noBuild ? ['--no-build'] : []), ...(t.verbose ? ['--verbose'] : []), ...t.extra],
    modifies: true, secretAt: [2],
  }),
};

/** Command line for the log with connection strings hidden. */
export function maskedLine(command: string, prefix: string[], c: EfCommand): string {
  const hide = new Set(c.secretAt ?? []);
  const q = (s: string): string => (/[\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
  return [command.split(/[\\/]/).pop() ?? command, ...prefix, ...c.args.map((a, i) => (hide.has(i) ? '"***"' : q(a)))].join(' ');
}

/* ------------------------------------------------------------------ parsers */

export interface MigrationInfo { id: string; name: string; applied?: boolean }

const ESC = /\u001b\[[0-9;]*[A-Za-z]/g;
const clean = (s: string): string => s.replace(ESC, '').replace(/^data:\s*/, '');

/** `--json` output (tolerant: the array may be wrapped in prefixes / BEGIN-END markers / log lines). */
export function parseMigrationsJson(lines: string[]): MigrationInfo[] | null {
  const text = lines.map(clean).join('\n');
  const a = text.indexOf('[');
  const b = text.lastIndexOf(']');
  if (a < 0 || b <= a) return null;
  try {
    const arr = JSON.parse(text.slice(a, b + 1)) as unknown;
    if (!Array.isArray(arr)) return null;
    return arr.flatMap((x): MigrationInfo[] => {
      const o = x as { id?: unknown; name?: unknown; safeName?: unknown; applied?: unknown };
      const id = typeof o.id === 'string' ? o.id : undefined;
      if (!id) return [];
      const name = typeof o.safeName === 'string' ? o.safeName : typeof o.name === 'string' ? o.name : id.replace(/^\d+_/, '');
      return [{ id, name, applied: typeof o.applied === 'boolean' ? o.applied : undefined }];
    });
  } catch { return null; }
}

/** Text output: `20240101120000_Initial` optionally followed by `(Pending)`. Applied status is unknown without a connection. */
export function parseMigrationsText(lines: string[]): MigrationInfo[] {
  const out: MigrationInfo[] = [];
  for (const raw of lines) {
    const m = /^\s*(\d{8,}_[A-Za-z0-9_.]+)(?:\s*\((Pending|Applied)\))?\s*$/i.exec(clean(raw));
    if (!m) continue;
    const st = m[2]?.toLowerCase();
    out.push({ id: m[1], name: m[1].replace(/^\d+_/, ''), applied: st === 'pending' ? false : st === 'applied' ? true : undefined });
  }
  return out;
}

export function parseDbContextList(lines: string[]): string[] {
  const skip = /^(Build|Done|info|warn|fail|data)$/i;
  return lines.map((l) => clean(l).trim()).filter((l) => /^[A-Za-z_][\w.]*$/.test(l) && !skip.test(l));
}

export function parseToolVersion(text: string): string | undefined {
  const all = clean(text).match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?/g);
  return all?.[all.length - 1];
}

export const major = (v: string | undefined): number | undefined => { const m = /^(\d+)\./.exec(v ?? ''); return m ? Number(m[1]) : undefined; };

/** Pure self-checks (run from the “EF: Run Parser Self-Checks” action). */
export function runEfSelfChecks(): { passed: number; failed: string[] } {
  const failed: string[] = [];
  let passed = 0;
  const eq = (name: string, a: unknown, b: unknown): void => { if (JSON.stringify(a) === JSON.stringify(b)) passed++; else failed.push(`${name}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`); };
  eq('text', parseMigrationsText(['Build started...', 'Build succeeded.', '20240101120000_Initial', '20240202_AddX (Pending)']).map((m) => [m.id, m.applied]), [['20240101120000_Initial', undefined], ['20240202_AddX', false]]);
  eq('json', parseMigrationsJson(['//BEGIN', '[{"id":"20240101_A","name":"A","safeName":"A","applied":true}]', '//END'])?.[0], { id: '20240101_A', name: 'A', applied: true });
  eq('json-null', parseMigrationsJson(['nothing']), null);
  eq('version', parseToolVersion('Entity Framework Core .NET Command-line Tools\n8.0.11'), '8.0.11');
  eq('name-ok', validateMigrationName('Add_User2'), null);
  eq('name-bad', validateMigrationName('2fast') !== null, true);
  const t: EfTarget = { project: 'a.csproj', startup: 'b.csproj', noBuild: true, verbose: false, extra: [] };
  eq('script-to-only', ef.script(t, { to: 'X', idempotent: true }).args.slice(0, 5), ['migrations', 'script', '0', 'X', '--idempotent']);
  eq('mask', maskedLine('dotnet-ef.exe', [], ef.update(t, undefined, 'Server=x;Password=p')).includes('Password'), false);
  eq('scaffold-secret', maskedLine('dotnet', ['ef'], ef.scaffold(t, { connection: 'Data Source=a.db', provider: 'Microsoft.EntityFrameworkCore.Sqlite', tables: [], dataAnnotations: false, noPluralize: false, noOnConfiguring: false, force: false })).includes('a.db'), false);
  return { passed, failed };
}
