import { platform, platformReady } from '@/app/services';

export interface ProcInfo { pid: number; name: string; commandLine?: string; title?: string; user?: string; dotnet: boolean }
const LAST_KEY = 'debug.lastAttach';

function parseCsv(text: string): string[][] {
  return text.split(/\r?\n/).filter(Boolean).map((line) => { const out: string[] = []; const re = /"((?:[^"]|"")*)"(?:,|$)/g; let m: RegExpExecArray | null; while ((m = re.exec(line))) out.push(m[1]!.replace(/""/g, '"')); return out; });
}
const PS = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;$ErrorActionPreference='SilentlyContinue';Get-CimInstance Win32_Process|ForEach-Object{$rc=$false;if($_.ExecutablePath){$rc=[IO.File]::Exists([IO.Path]::ChangeExtension($_.ExecutablePath,'runtimeconfig.json'))};[pscustomobject]@{pid=$_.ProcessId;name=$_.Name;cmd=$_.CommandLine;rc=$rc}}|ConvertTo-Json -Compress";
/** .NET heuristic (loading coreclr.dll is not cheap to detect): dotnet host, or an exe with a sibling .runtimeconfig.json. */
const isDotnet = (name: string, cmd: string | undefined, rc: boolean): boolean => rc || /^dotnet(\.exe)?$/i.test(name) || /dotnet/i.test(name) || (!!cmd && /\bdotnet(\.exe)?"?\s+.*\.dll/i.test(cmd));

/** One-off process snapshot (never polled). PowerShell for command lines, `tasklist /V` for user and window title. */
export async function listProcesses(): Promise<ProcInfo[]> {
  const p = platform();
  if (!p.system.capabilities.nativeLsp) return [
    { pid: 4120, name: 'dotnet.exe', commandLine: 'dotnet exec Demo.dll --urls http://localhost:5000', user: 'DEMO\\dev', title: '', dotnet: true },
    { pid: 5588, name: 'Demo.Worker.exe', commandLine: 'C:\\demo\\Demo.Worker.exe', user: 'DEMO\\dev', dotnet: true },
    { pid: 812, name: 'explorer.exe', user: 'DEMO\\dev', title: '', dotnet: false },
    { pid: 3004, name: 'chrome.exe', commandLine: 'chrome.exe --type=browser', user: 'DEMO\\dev', title: 'Kekenik', dotnet: false },
  ];
  const [ps, tl] = await Promise.all([
    p.process.run({ command: 'powershell', args: ['-NoProfile', '-NonInteractive', '-Command', PS], timeoutMs: 25000 }).catch(() => undefined),
    p.process.run({ command: 'tasklist', args: ['/FO', 'CSV', '/V', '/NH'], timeoutMs: 15000 }).catch(() => undefined),
  ]);
  const extra = new Map<number, { user?: string; title?: string; name: string }>();
  for (const r of parseCsv(tl?.stdout ?? '')) { const pid = Number(r[1]); if (pid) extra.set(pid, { name: r[0] ?? '', user: r[6] && r[6] !== 'N/A' ? r[6] : undefined, title: r[8] && r[8] !== 'N/A' ? r[8] : undefined }); }
  const out: ProcInfo[] = [];
  const raw = ps && ps.code === 0 && ps.stdout.trim() ? (() => { try { const j: unknown = JSON.parse(ps.stdout); return Array.isArray(j) ? j : [j]; } catch { return undefined; } })() : undefined;
  if (raw) for (const r of raw as { pid?: number; name?: string; cmd?: string | null; rc?: boolean }[]) {
    if (!r.pid || !r.name) continue; const x = extra.get(r.pid);
    out.push({ pid: r.pid, name: r.name, commandLine: r.cmd ?? undefined, user: x?.user, title: x?.title, dotnet: isDotnet(r.name, r.cmd ?? undefined, r.rc === true) });
  } else for (const [pid, x] of extra) out.push({ pid, name: x.name, user: x.user, title: x.title, dotnet: isDotnet(x.name, undefined, false) });
  if (!out.length) throw new Error('Could not list processes (PowerShell and tasklist both failed).');
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.pid - b.pid);
}
export async function lastAttach(): Promise<{ name: string; pid: number } | undefined> { return (await platformReady).store.get<{ name: string; pid: number }>(LAST_KEY); }
export async function rememberAttach(p: ProcInfo): Promise<void> { await (await platformReady).store.set(LAST_KEY, { name: p.name, pid: p.pid }); }
