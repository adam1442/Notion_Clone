/** Keeps legacy (non-SDK) .csproj files in sync when Explorer renames, moves or deletes files. SDK projects need nothing. */
import { platformReady } from '@/app/services';
import { createLogger } from '@/core/log';
import { dirname, isUnder, relative } from '@/platform/path';
import { writeText } from '@/platform/fsUtils';
import { notify } from '@/state/notifications.store';
import { syncLegacyProjectItems } from './legacyProjectEdit';
import { reloadProject, useProjects } from './projectStore';

const log = createLogger('legacy-sync');

/** `to === null` = deletion. Never throws; reports a toast with Undo for every project it changed. */
export async function syncLegacyProjects(from: string, to: string | null): Promise<void> {
  try {
    const legacy = Object.values(useProjects.getState().models).filter((m) => m.style === 'legacy' && isUnder(dirname(m.path), from, true));
    if (legacy.length === 0) return;
    const fs = (await platformReady).fs;
    for (const proj of legacy) {
      const pdir = dirname(proj.path);
      const original = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await fs.readBytes(proj.path));
      const target = to !== null && isUnder(pdir, to, true) ? relative(pdir, to) : null;
      const { text, changed } = syncLegacyProjectItems(original, relative(pdir, from), target);
      if (!changed) continue;
      await writeText(fs, proj.path, text);
      await reloadProject(proj.path);
      const name = proj.path.slice(proj.path.lastIndexOf('/') + 1);
      notify({
        kind: 'info', title: `Updated ${name}`, message: `${changed} item${changed === 1 ? '' : 's'} ${to === null ? 'removed from' : 'updated in'} the project file.`, timeoutMs: 8000,
        actions: [{ label: 'Undo', run: () => void writeText(fs, proj.path, original).then(() => reloadProject(proj.path)) }],
      });
    }
  } catch (err) {
    log.warn('legacy project sync failed', err);
  }
}
