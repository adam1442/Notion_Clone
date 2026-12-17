import { create } from 'zustand';

export type WorkspaceKind = 'none' | 'solution' | 'project' | 'folder';

export interface WorkspaceState {
  root?: string;
  /** The .sln/.slnx/.csproj that defines the workspace (undefined for plain folders). */
  entryFile?: string;
  kind: WorkspaceKind;
  name: string;
  /** Delegates to features/project/workspaceOpen (discovery rules, chooser dialog, session restore). */
  openWorkspace(path: string): Promise<void>;
  closeWorkspace(): void;
}

export const useWorkspace = create<WorkspaceState>((set) => ({
  kind: 'none',
  name: '',
  openWorkspace: async (path) => {
    // The real project system (agent 4): discovery, solution models, session restore.
    const m = await import('@/features/project/workspaceOpen');
    await m.openWorkspace(path);
  },
  closeWorkspace: () => {
    set({ root: undefined, entryFile: undefined, kind: 'none', name: '' });
    void import('@/features/project/workspaceOpen').then((m) => m.onWorkspaceClosed());
  },
}));
