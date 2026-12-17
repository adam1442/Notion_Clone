import { create } from 'zustand';

/** Small UI-only state shared between the service layer and React components. */
export const useEditorUi = create<{ goToLineOpen: boolean }>(() => ({ goToLineOpen: false }));

export function openGoToLine(): void {
  useEditorUi.setState({ goToLineOpen: true });
}

export type CloseChoice = 'save' | 'discard' | 'cancel';

export const useCloseConfirm = create<{ request: { paths: string[]; resolve(c: CloseChoice): void } | null }>(() => ({ request: null }));

/** Asks what to do with unsaved changes (Rider: Save / Don't Save / Cancel). */
export function confirmClose(paths: string[]): Promise<CloseChoice> {
  return new Promise((resolve) => {
    useCloseConfirm.setState({
      request: {
        paths,
        resolve: (c) => {
          useCloseConfirm.setState({ request: null });
          resolve(c);
        },
      },
    });
  });
}

/** Caret/selection of the focused editor (status bar). Updated by `MonacoHost`. */
export const useCaret = create<{ line: number; column: number; selChars: number; selLines: number; hasModel: boolean }>(() => ({
  line: 1,
  column: 1,
  selChars: 0,
  selLines: 0,
  hasModel: false,
}));
