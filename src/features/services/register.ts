import { registerAction } from '@/actions/registry';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { useServicesUi } from './servicesStore';

// Agent 5: Services (processes, language server, memory sparklines) + Output (LSP log, application log).
toolWindows.register({ id: 'services', category: 'Tools', defaultVisible: false, description: 'Running services and processes.', title: 'Services', icon: 'info', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 280, shortcutIndex: 8, component: () => import('./ServicesPanel') });

registerAction({ id: 'services.open', title: 'Services', category: 'Tool Windows', run: () => useLayout.getState().showToolWindow('services') });
registerAction({
  id: 'services.showOutput', title: 'Show Output Log', category: 'Tool Windows',
  run: (ctx) => {
    const src = (ctx.args as { source?: 'lsp' | 'app' } | undefined)?.source;
    useServicesUi.getState().setTab('output');
    if (src) useServicesUi.getState().setOutput(src);
    useLayout.getState().showToolWindow('services');
  },
});
// Replaces agent 3's dev-route hook: the language server log now has a real viewer.
registerAction({
  id: 'lsp.showLog', title: 'Show Language Server Log', category: 'Language Server',
  run: () => {
    useServicesUi.getState().setTab('output');
    useServicesUi.getState().setOutput('lsp');
    useLayout.getState().showToolWindow('services');
  },
});
registerAction({
  id: 'lsp.showFeatureDiagnostics', title: 'Language Features Diagnostics', category: 'Language Server',
  aliases: ['inlay hints not working', 'codelens diagnostics', 'lsp capabilities'],
  run: () => {
    useServicesUi.getState().setTab('output');
    useServicesUi.getState().setOutput('features');
    useLayout.getState().showToolWindow('services');
  },
});
