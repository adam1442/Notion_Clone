import { platform } from '@/app/services';
import { DotnetService } from '@/features/dotnet/service';
import { openWorkspace } from '@/features/project/workspaceOpen';
import { addTrustedPath } from '@/features/trust/trustCore';
import { notify } from '@/state/notifications.store';
import { GUIDE } from '../strings.guide';
import { createPlayground, frameworkFor } from './playground';

const T = GUIDE.playground;

/** Action "Create Profiler Playground…": pick a folder, write the sample, open it. */
export async function createPlaygroundInteractive(): Promise<void> {
  const parent = await platform().dialog.pickFolder({ title: T.pick });
  if (!parent) return;
  try {
    const info = await DotnetService.info().catch(() => null);
    const made = await createPlayground(parent, frameworkFor(info?.tfms ?? []), platform().fs);
    addTrustedPath(made.dir); // files that ship with the IDE, written at the user's request
    await openWorkspace(made.solution);
    notify({ kind: 'success', title: T.created, message: T.createdHint, timeoutMs: 8000 });
  } catch (e) {
    const exists = (e as { code?: string }).code === 'E_EXISTS';
    notify({ kind: 'warning', title: T.failed, message: exists ? T.exists : e instanceof Error ? e.message : String(e), timeoutMs: 8000 });
  }
}
