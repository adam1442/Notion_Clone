import { registerAction } from '@/actions/registry';
import { useWorkspace } from '@/state/workspace.store';
import { showDialog } from '@/features/project/dialogs';

type Args = { solutionDir?: string; path?: string } | undefined;

async function showNew(mode: 'solution' | 'project', args: Args): Promise<void> {
  const { NewSolutionDialog } = await import('./NewSolutionDialog');
  const ws = useWorkspace.getState();
  const sln = ws.entryFile && /\.(sln|slnx)$/i.test(ws.entryFile) ? ws.entryFile : undefined;
  await showDialog<void>((close) => <NewSolutionDialog mode={mode} existingSolution={mode === 'project' ? sln : undefined} location={mode === 'project' ? (args?.solutionDir ?? ws.root) : undefined} close={close} />);
}

registerAction({ id: 'file.newSolution', title: 'New Solution…', category: 'File', aliases: ['new project', 'create solution', 'dotnet new'], run: (_c, a) => showNew('solution', a as Args) });
registerAction({ id: 'project.newProject', title: 'New Project…', category: 'Project', run: (_c, a) => showNew(useWorkspace.getState().kind === 'none' ? 'solution' : 'project', a as Args) });
registerAction({ id: 'project.addNew', title: 'Add New Project…', category: 'Project', run: (_c, a) => showNew(useWorkspace.getState().kind === 'none' ? 'solution' : 'project', a as Args) });
registerAction({ id: 'project.addExisting', title: 'Add Existing Project…', category: 'Project', run: () => void import('./NewSolutionDialog').then((m) => m.addExistingProject()) });
registerAction({ id: 'solution.addExistingProject', title: 'Add Existing Project to Solution…', category: 'Project', run: (_c, a) => void import('./NewSolutionDialog').then((m) => m.addExistingProject((a as Args)?.path)) });
