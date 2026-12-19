import { create } from 'zustand';

/**
 * Tiny cross-window bridge: the Structure window reports the node under the pointer (1-based position of its name in a .xaml file) and the
 * preview highlights the matching element. Kept dependency-free so the Structure panel can import it without pulling the preview in.
 */
export const usePreviewBridge = create<{ hover: { path: string; line: number; col: number } | null }>(() => ({ hover: null }));

export function reportStructureHover(path: string | null, line = 0, col = 0): void {
  if (!path || !/\.xaml$/i.test(path)) {
    if (usePreviewBridge.getState().hover) usePreviewBridge.setState({ hover: null });
    return;
  }
  usePreviewBridge.setState({ hover: { path, line, col } });
}
