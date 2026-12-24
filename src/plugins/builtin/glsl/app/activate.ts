// Application wiring of the plugin. Everything registered here goes into `ctx.subscriptions`.
import { platform } from '@/app/services';
import { toDisposable } from '@/core/disposable';
import { runInScope } from '@/core/registrationScope';
import { getDoc } from '@/features/editor/service/documents';
import { useGroups } from '@/features/editor/service/groupsStore';
import { onMonacoLoaded } from '@/features/editor/monaco/loader';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { useTrust } from '@/features/trust/trustCore';
import type { PluginContext } from '@/plugins/api/types';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { startIntegration } from '../editor/integration';
import { startToolchain } from './toolchain/register';
import { CATEGORY, settingDefinitions } from '../editor/settings';
import { clearProblems, createAppHost } from './appHost';
import { registerCommands } from './commands';
import { setActiveController } from './session';
import { useShaderStatus } from './statusStore';
import { TargetWidget } from './TargetWidget';
import './glsl.css';

const TIP_KEY = 'targetTipShown';

/** Re-reads settings only when a GLSL-relevant value changed. */
const settingsKey = (values: Record<string, unknown>): string =>
  JSON.stringify(Object.entries(values).filter(([k]) => k.startsWith('glsl.') || k === 'system.powerSave').sort());

export function activateInApp(ctx: PluginContext): void {
  const store = ctx.subscriptions;
  const own = (dispose: () => void): void => void store.add(toDisposable(dispose));

  runInScope(store, () => {
    registerSettings(settingDefinitions());
    registerSettingsPage({ path: CATEGORY, title: 'GLSL', keywords: ['shader', 'glsl', 'opengl', 'vulkan', 'spir-v', 'glslang'], load: () => import('./toolchain/Provisioning') });
    statusBarWidgets.register({ id: 'glsl.target', title: 'Shader Target', align: 'right', priority: 15, component: TargetWidget });
  });
  registerCommands(ctx);

  const monacoSubscription = onMonacoLoaded((monaco) => {
    const integration = startIntegration(createAppHost(monaco));
    const { controller } = integration;
    setActiveController(controller);
    store.add(integration);
    startToolchain(ctx, monaco);

    let key = settingsKey(useSettings.getState().values);
    own(
      useSettings.subscribe((s) => {
        const next = settingsKey(s.values);
        if (next !== key) {
          key = next;
          controller.settingsChanged();
        }
      }),
    );
    own(useTrust.subscribe((s, previous) => void (s.trusted !== previous.trusted && controller.settingsChanged())));

    // The focused shader is analysed first; background documents wait a little longer.
    const focus = (): void => {
      const { groups, focused } = useGroups.getState();
      const path = groups[focused]?.active;
      const model = path ? getDoc(path)?.model : undefined;
      if (model) controller.client.setActive(model.uri.toString());
    };
    focus();
    own(useGroups.subscribe(focus));

    // External changes to include files and to .kekenik/shader-targets.json.
    let unwatch: (() => void) | null = null;
    let watched: string | undefined;
    let closed = false;
    const watch = async (root: string | undefined): Promise<void> => {
      if (root === watched) return;
      watched = root;
      unwatch?.();
      unwatch = null;
      await controller.reloadTargets();
      if (!root) return;
      const stop = await platform().fs.watch(
        root,
        (batch) => {
          if (!controller.client.openCount) return;
          const paths = batch.map((c) => c.path);
          controller.client.filesChanged(paths);
          if (paths.some((p) => p.endsWith('/.kekenik/shader-targets.json'))) void controller.reloadTargets();
        },
        { ignore: ['.git', 'bin', 'obj', 'node_modules'] },
      );
      if (closed || watched !== root) stop();
      else unwatch = stop;
    };
    const report = (e: unknown): void => ctx.log.warn(`file watching is unavailable: ${String(e)}`);
    void watch(useWorkspace.getState().root).catch(report);
    own(useWorkspace.subscribe((s) => void watch(s.root).catch(report)));
    own(() => {
      closed = true;
      unwatch?.();
      setActiveController(null);
      clearProblems();
      useShaderStatus.setState({ byUri: {} });
    });
  });
  store.add(monacoSubscription);

  let tipHandled = false;
  own(
    useShaderStatus.subscribe((s) => {
      if (tipHandled || !Object.keys(s.byUri).length) return;
      tipHandled = true;
      void (async () => {
        if (await ctx.storage.get<boolean>(TIP_KEY)) return;
        await ctx.storage.set(TIP_KEY, true);
        notify({ kind: 'info', title: 'GLSL Shader Tools', message: 'The status bar shows what this shader is checked against. Click it to choose OpenGL, OpenGL ES or Vulkan.' });
      })().catch((e: unknown) => ctx.log.warn(String(e)));
    }),
  );
}
