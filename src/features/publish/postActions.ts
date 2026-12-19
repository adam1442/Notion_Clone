import { platform } from '@/app/services';
import { basename, dirname, join } from '@/platform/path';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const q = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/**
 * Zip creation through PowerShell + System.IO.Compression.ZipFile.CreateFromDirectory.
 * Why not a JS zip: a streaming JS zip would read every file through the webview (a 150 MB exe means 150 MB+ buffers on a weak laptop);
 * the .NET call streams from disk in a child process and uses forward-slash entry names on .NET Framework ≥ 4.6.1 (Windows PowerShell 5.1's
 * Compress-Archive writes backslashes, which 7-Zip/Linux tools mis-read). The zip is written next to the output folder, never inside it.
 */
export async function zipFolder(dir: string, zipPath: string): Promise<{ ok: boolean; error?: string }> {
  const script = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    `$s=${q(dir.replace(/\//g, '\\').replace(/\\+$/, ''))}`,
    `$z=${q(zipPath.replace(/\//g, '\\'))}`,
    'if (Test-Path -LiteralPath $z) { Remove-Item -LiteralPath $z -Force }',
    '[System.IO.Compression.ZipFile]::CreateFromDirectory($s, $z, [System.IO.Compression.CompressionLevel]::Optimal, $false)',
  ].join('; ');
  try {
    const r = await platform().process.run({ command: 'powershell', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], timeoutMs: 15 * 60_000 });
    return r.code === 0 ? { ok: true } : { ok: false, error: (r.stderr || r.stdout || `PowerShell exited with code ${r.code}`).trim().slice(0, 600) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export const defaultZipPath = (outDir: string, label: string): string => join(dirname(outDir.replace(/[\\/]+$/, '')), `${label}.zip`);

/** Starts the published exe, waits `seconds`, then kills the process tree. Passes when the process is still alive (a GUI app) or exits with 0. */
export async function smokeLaunch(exe: string, cwd: string, seconds: number): Promise<{ ok: boolean; message: string }> {
  try {
    const h = await platform().process.spawn({ command: exe, args: [], cwd, killTreeOnExit: true });
    const early = await Promise.race([h.exited, sleep(seconds * 1000).then(() => 'alive' as const)]);
    if (early === 'alive') {
      await h.kill(true).catch(() => undefined);
      return { ok: true, message: `${basename(exe)} was still running after ${seconds} s (killed). The app starts.` };
    }
    return early === 0 ? { ok: true, message: `${basename(exe)} exited with code 0 within ${seconds} s.` } : { ok: false, message: `${basename(exe)} exited early with code ${early}. Run it from a terminal to see the error.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
