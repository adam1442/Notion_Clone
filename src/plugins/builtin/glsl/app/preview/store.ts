// What the preview window shows: the pinned file, or the active shader.
import { create } from 'zustand';

export const usePreviewTarget = create<{ pinned: string | null }>(() => ({ pinned: null }));
