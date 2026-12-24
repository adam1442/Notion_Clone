import { useServicesUi } from '@/features/services/servicesStore';
import { useLayout } from '@/state/layout.store';

/** Opens the Services tool window on Output ▸ Language Server Log. */
export function showLanguageServerLog(): void {
  const services = useServicesUi.getState();
  services.setOutput('lsp');
  services.setTab('output');
  useLayout.getState().showToolWindow('services');
}
