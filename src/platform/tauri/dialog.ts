import type { DialogService } from '../types';
import { invoke } from './core';

/** Native pickers (Rust `dialog_*`, tauri-plugin-dialog). Cancel resolves to `null`. */
export class TauriDialog implements DialogService {
  async pickFolder(o?: { title?: string }): Promise<string | null> {
    return (await invoke<string | null>('dialog_pick_folder', { title: o?.title })) ?? null;
  }

  async pickFile(o?: { title?: string; filters?: { name: string; extensions: string[] }[] }): Promise<string | null> {
    return (await invoke<string | null>('dialog_pick_file', { title: o?.title, filters: o?.filters })) ?? null;
  }

  async saveAs(o?: { defaultPath?: string }): Promise<string | null> {
    return (await invoke<string | null>('dialog_save_as', { defaultPath: o?.defaultPath })) ?? null;
  }
}
