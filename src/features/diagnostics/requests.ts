import { create } from 'zustand';
import type { Override } from './types';

/** One-shot request from the lightbulb / context menu to the “Severity by Code & Groups” settings page. */
interface CodeRequest {
  code: string | null;
  /** Open the “write to .editorconfig” dialog for this severity. */
  editorconfig: Override | null;
  set(code: string, editorconfig?: Override | null): void;
  clear(): void;
}
export const useCodeRequest = create<CodeRequest>((set) => ({
  code: null,
  editorconfig: null,
  set: (code, editorconfig = null) => set({ code, editorconfig }),
  clear: () => set({ code: null, editorconfig: null }),
}));
