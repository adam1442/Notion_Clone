export interface RuntimeInfo {
  portable: boolean;
  dataDir: string;
  version: string;
  webview2Version: string | null;
  osBuild: string | null;
  warning: string | null;
}

/** Platform boundary keeps native APIs out of features and lets web/tests stay dependency-free. */
export interface PlatformService {
  readonly isDesktop: boolean;
  runtimeInfo(): Promise<RuntimeInfo | null>;
  showMainWindow(): Promise<void>;
  minimizeWindow(): Promise<void>;
  toggleMaximizeWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  openDataFolder(): Promise<void>;
}
