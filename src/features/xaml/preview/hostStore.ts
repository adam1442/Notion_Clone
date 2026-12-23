import { create } from 'zustand';

export type HostState = 'stopped' | 'starting' | 'ready' | 'restarting' | 'missing' | 'runtimeMissing' | 'failed' | 'disabled';

export interface HostHelp { command?: string; url?: string }

export interface HostStatus {
  state: HostState;
  pid?: number;
  version?: string;
  runtime?: string;
  wpf?: string;
  /** True for the browser-preview demo renderer (not the real WPF host). */
  demo: boolean;
  /** hello (v2): negotiated protocol, host capabilities, WPF major the host really runs on. */
  protocol?: number;
  capabilities?: string[];
  wpfMajor?: number;
  /** WPF major of the project that owns the previewed file (`resolveWpfMajorFor`), set by the controller. */
  targetMajor?: number;
  path?: string;
  message?: string;
  help?: HostHelp;
  retries: number;
  renders: number;
  lastMs?: number;
  startedAt?: number;
}

/** Tiny store (no heavy imports): read by the Services window, the preview toolbar and the settings page. */
export const usePreviewHost = create<HostStatus>(() => ({ state: 'stopped', demo: false, retries: 0, renders: 0 }));
export const patchHost = (p: Partial<HostStatus>): void => usePreviewHost.setState(p);

export const RUNTIME_HELP: HostHelp = { command: 'winget install Microsoft.DotNet.DesktopRuntime.8', url: 'https://dotnet.microsoft.com/download/dotnet/8.0' };
export const RUNTIME_MESSAGE = 'The XAML preview host needs the .NET 8+ Desktop Runtime. Install the .NET 8+ Desktop Runtime (x64) and press “Restart host”.';
