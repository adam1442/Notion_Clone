import { platform } from '@/app/services';
import { join } from '@/platform/path';
import { useSettings } from '@/state/settings.store';

export interface AdapterInfo { path: string; version: string }
/** Only accepts an executable which responds successfully within five seconds. No downloads. */
export async function validateAdapter(path: string): Promise<AdapterInfo> {
  const r = await platform().process.run({ command: path, args: ['--version'], timeoutMs: 5000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout || `netcoredbg exited with ${r.code}`).trim());
  return { path, version: (r.stdout || r.stderr).trim() || 'version not reported' };
}
export async function discoverAdapter(): Promise<AdapterInfo | null> {
  const p = platform();
  const info = await p.system.info();
  const env = await p.system.env();
  const configured = useSettings.getState().values['debug.netcoredbgPath'];
  const path = await p.process.which('netcoredbg');
  const candidates = [typeof configured === 'string' ? configured : '', join(info.appDataDir, 'tools/netcoredbg/netcoredbg.exe'), path ?? '', 'C:/netcoredbg/netcoredbg.exe', 'C:/Tools/netcoredbg/netcoredbg.exe', env.LOCALAPPDATA ? join(env.LOCALAPPDATA, 'netcoredbg/netcoredbg.exe') : ''];
  for (const candidate of [...new Set(candidates.filter(Boolean))]) {
    try { return await validateAdapter(candidate); } catch { /* try the next location */ }
  }
  return null;
}
export async function selectAdapter(): Promise<AdapterInfo | null> {
  const path = await platform().dialog.pickFile({ title: 'Select netcoredbg.exe', filters: [{ name: 'Executable', extensions: ['exe'] }] });
  if (!path) return null;
  const info = await validateAdapter(path);
  useSettings.getState().setValue('debug.netcoredbgPath', path);
  return info;
}
