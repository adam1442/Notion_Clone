import type { ComponentType } from 'react';
import { create } from 'zustand';

interface EditorSlotState {
  component: ComponentType | null;
}

export const useEditorSlot = create<EditorSlotState>(() => ({ component: null }));

/** Agent 2 calls this once to plug the editor area (tabs + Monaco) into the editor island. */
export function setEditorIslandComponent(component: ComponentType | null): void {
  useEditorSlot.setState({ component });
}
