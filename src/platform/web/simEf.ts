import type { FileSystemService } from '../types';
import type { SimIo } from './simDotnet';

/**
 * DEMO ONLY (browser preview): a tiny simulated `dotnet ef` / `dotnet tool install dotnet-ef` so the Entity Framework window is
 * testable without a SDK. It keeps an in-memory migration list, writes placeholder migration files into the memory file system
 * and prints output shaped like the real tool. It proves nothing about real tool behaviour (see docs/EF_TOOLS.md).
 */
interface SimMigration { id: string; name: string; applied: boolean }
const migrations: SimMigration[] = [
  { id: '20240301101500_InitialCreate', name: 'InitialCreate', applied: true },
  { id: '20240412093000_AddOrders', name: 'AddOrders', applied: false },
];
let installed = false;
const enc = new TextEncoder();
const out = (io: SimIo, ...lines: string[]): void => io.out(lines.join('\r\n') + '\r\n');
const opt = (args: string[], name: string): string | undefined => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const dirOf = (p: string): string => p.replace(/\\/g, '/').replace(/\/[^/]*$/, '');
const stamp = (): string => new Date().toISOString().replace(/\D/g, '').slice(0, 14);

export async function simTool(args: string[], fs: FileSystemService, io: SimIo): Promise<number> {
  const sub = args[1];
  if (sub !== 'install' && sub !== 'update') { out(io, 'Tool command simulated: nothing to do.'); return 0; }
  const toolPath = opt(args, '--tool-path');
  if (toolPath) {
    await fs.mkdir(toolPath, true);
    await fs.writeBytes(`${toolPath.replace(/\\/g, '/')}/dotnet-ef.exe`, enc.encode('demo'));
  }
  installed = true;
  out(io, '(web demo — simulated)', "You can invoke the tool using the following command: dotnet-ef", "Tool 'dotnet-ef' (version '8.0.11') was successfully installed.");
  return 0;
}

export function simToolManifest(io: SimIo): number { out(io, '(web demo — simulated)', 'The template "Dotnet local tool manifest file" was created successfully.'); return 0; }

export async function simEf(args: string[], fs: FileSystemService, io: SimIo): Promise<number> {
  const a = args.slice(1); // drop "ef"
  if (!installed) { out(io, 'Could not execute because the specified command or file was not found.', 'Possible reasons for this include:', '  * You misspelled a built-in dotnet command.', '  * You intended to execute a .NET program, but dotnet-ef does not exist.'); return 1; }
  if (a[0] === '--version') { out(io, 'Entity Framework Core .NET Command-line Tools', '8.0.11'); return 0; }
  const project = opt(a, '--project') ?? '';
  const dir = dirOf(project);
  io.out('Build started...\r\n');
  await io.sleep(250);
  io.out('Build succeeded.\r\n');
  const [g, s] = [a[0], a[1]];
  if (g === 'migrations' && s === 'list') {
    if (a.includes('--help')) { out(io, 'Usage: dotnet ef migrations list [options]', 'Options:', '  --connection <CONNECTION>  The connection string to the database.', '  --no-connect               Skip connection check.', '  --json                     Show JSON output.'); return 0; }
    if (a.includes('--json')) out(io, JSON.stringify(migrations.map((m) => ({ id: m.id, name: m.name, safeName: m.name, applied: m.applied }))));
    else out(io, ...migrations.map((m) => `${m.id}${m.applied ? '' : ' (Pending)'}`));
    return 0;
  }
  if (g === 'migrations' && s === 'add') {
    const name = a[2] ?? 'Migration';
    const id = `${stamp()}_${name}`;
    migrations.push({ id, name, applied: false });
    const outDir = opt(a, '--output-dir') ?? 'Migrations';
    await fs.mkdir(`${dir}/${outDir}`, true);
    await fs.writeBytes(`${dir}/${outDir}/${id}.cs`, enc.encode(`// Demo migration\nnamespace Demo.Migrations;\n\npublic partial class ${name}\n{\n    protected void Up() { }\n    protected void Down() { }\n}\n`));
    out(io, 'Done. To undo this action, use \'ef migrations remove\'');
    return 0;
  }
  if (g === 'migrations' && s === 'remove') {
    const last = migrations.pop();
    if (!last) { out(io, 'fail: No migrations were found.'); return 1; }
    await fs.remove(`${dir}/Migrations/${last.id}.cs`).catch(() => undefined);
    out(io, 'Removing migration \'' + last.id + '\'.', 'Done.');
    return 0;
  }
  if (g === 'migrations' && s === 'script') {
    const text = '-- Demo script (simulated)\nCREATE TABLE "Orders" ("Id" INTEGER NOT NULL);\n';
    const o = opt(a, '--output');
    if (o) { await fs.writeBytes(o, enc.encode(text)); out(io, 'Done.'); } else io.out(text);
    return 0;
  }
  if (g === 'database' && s === 'update') {
    for (const m of migrations) if (!m.applied) { out(io, `info: Applying migration '${m.id}'.`); m.applied = true; await io.sleep(120); }
    out(io, 'Done.');
    return 0;
  }
  if (g === 'database' && s === 'drop') { out(io, "Dropping database 'Demo.db' on server 'Data Source=Demo.db'.", 'Successfully dropped database.'); migrations.forEach((m) => { m.applied = false; }); return 0; }
  if (g === 'dbcontext' && s === 'info') { out(io, 'Provider name: Microsoft.EntityFrameworkCore.Sqlite', 'Database name: main', 'Data source: Demo.db', 'Options: None'); return 0; }
  if (g === 'dbcontext' && s === 'list') { out(io, 'Demo.Data.AppDbContext'); return 0; }
  out(io, `(web demo) 'dotnet ef ${a.slice(0, 2).join(' ')}' is not simulated.`);
  return 0;
}
