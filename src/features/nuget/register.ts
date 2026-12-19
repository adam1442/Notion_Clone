import { registerAction } from '@/actions/registry';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { NuGetService, useNuGet } from './nugetService';

// Agent 5: NuGet manager (Installed / Browse / Updates). Data: NuGet v3 over HttpService, offline demo data as fallback.
toolWindows.register({ id: 'nuget', category: 'Project', defaultVisible: false, description: 'Browse, install and update NuGet packages.', title: 'NuGet', icon: 'package', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 320, component: () => import('./NuGetPanel') });

interface PkgArgs { projectPath?: string; id?: string; version?: string }
const a = (x: unknown): PkgArgs => (x && typeof x === 'object' ? (x as PkgArgs) : {});

registerAction({ id: 'nuget.open', title: 'NuGet Packages', category: 'Tool Windows', run: () => useLayout.getState().showToolWindow('nuget') });
registerAction({
  id: 'nuget.manage', title: 'Manage NuGet Packages…', category: 'NuGet',
  run: (ctx) => {
    const p = a(ctx.args).projectPath;
    if (p) useNuGet.setState({ target: p });
    useLayout.getState().showToolWindow('nuget');
  },
});
registerAction({
  id: 'nuget.install', title: 'Install NuGet Package', category: 'NuGet',
  run: async (ctx) => {
    const { projectPath, id, version } = a(ctx.args);
    if (projectPath && id) await NuGetService.install(projectPath, id, version);
    else useLayout.getState().showToolWindow('nuget');
  },
});
registerAction({ id: 'nuget.restore', title: 'Restore NuGet Packages', category: 'NuGet', run: async (ctx) => void (await NuGetService.restoreAll(a(ctx.args).projectPath)) });
registerAction({
  id: 'nuget.updatePackage', title: 'Update NuGet Package', category: 'NuGet',
  run: async (ctx) => {
    const { projectPath, id, version } = a(ctx.args);
    if (projectPath && id) await NuGetService.update(projectPath, id, version);
  },
});
registerAction({
  id: 'nuget.removePackage', title: 'Remove NuGet Package', category: 'NuGet',
  run: async (ctx) => {
    const { projectPath, id } = a(ctx.args);
    if (projectPath && id) await NuGetService.remove(projectPath, id);
  },
});
