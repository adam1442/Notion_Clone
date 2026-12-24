import { useLayout } from '@/state/layout.store';
import { usePreviewTarget } from '../preview/store';

export const PREVIEW_WINDOW = 'glsl.preview';

/** Opens the preview. It follows the active shader unless it is pinned. */
export function showPreview(): void {
  usePreviewTarget.setState({ pinned: null });
  useLayout.getState().showToolWindow(PREVIEW_WINDOW);
}
