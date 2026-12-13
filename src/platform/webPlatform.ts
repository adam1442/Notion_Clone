import type { PlatformService } from './types';

export const webPlatform: PlatformService = {
  isDesktop: false,
  runtimeInfo: async () => null,
  showMainWindow: async () => undefined,
  minimizeWindow: async () => undefined,
  toggleMaximizeWindow: async () => undefined,
  closeWindow: async () => undefined,
  openDataFolder: async () => undefined,
};
