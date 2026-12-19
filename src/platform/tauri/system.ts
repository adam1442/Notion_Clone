import type { ProcessStats, SystemService } from '../types';
import { invoke } from './core';

export class TauriSystem implements SystemService {
  /** All three are genuinely native (ConPTY terminal, language-server host, real disk). */
  readonly capabilities = { nativeFs: true, nativePty: true, nativeLsp: true } as const;

  info() {
    return invoke<Awaited<ReturnType<SystemService['info']>>>('system_info');
  }

  memory() {
    return invoke<Awaited<ReturnType<SystemService['memory']>>>('system_memory');
  }

  processStats(pids: number[]): Promise<ProcessStats> {
    return invoke<ProcessStats>('system_process_stats', { pids });
  }

  env(): Promise<Record<string, string>> {
    return invoke('system_env');
  }

  async openExternal(url: string): Promise<void> {
    await invoke<void>('system_open_external', { url });
  }

  async revealInOsExplorer(path: string): Promise<void> {
    await invoke<void>('system_reveal_in_explorer', { path });
  }
}
