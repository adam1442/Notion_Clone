import { Deferred } from '@/core/async';
import { getPlatform, type Platform } from '@/platform';
import { withSessionCap } from '@/state/sessionCap';

let current: Platform | null = null;
const ready = new Deferred<Platform>();
let started: Promise<void> | null = null;

/** Resolves once the platform is created. Never block first paint on it. */
export const platformReady: Promise<Platform> = ready.promise;

/** Synchronous access for code that only runs after boot (commands, effects). */
export function platform(): Platform {
  if (!current) throw new Error('Platform is not ready yet');
  return current;
}

export function startServices(): Promise<void> {
  started ??= (async () => {
    const p = await getPlatform();
    p.store = withSessionCap(p.store);
    // Workspace Trust: guarded process / pty / language-server services (docs/WORKSPACE_TRUST.md). Before anyone can use `platform()`.
    (await import('@/features/trust/guards')).installTrustGuards(p);
    current = p;
    ready.resolve(p);
    if (!p.system.capabilities.nativeFs) {
      const { seedSampleWorkspace } = await import('@/demo/sampleWorkspace');
      await seedSampleWorkspace(p.fs);
      const { seedEditorFixtures } = await import('@/demo/editorFixtures');
      await seedEditorFixtures(p.fs);
      const { seedProjectSamples } = await import('@/demo/projectSamples');
      await seedProjectSamples(p.fs);
    }
  })();
  return started;
}
