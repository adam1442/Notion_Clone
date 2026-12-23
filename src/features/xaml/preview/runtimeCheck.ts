import { RUNTIME_MESSAGE, type HostHelp } from './hostStore';

/** Pure logic of WP-A: which .NET Desktop Runtime the project needs, whether the preview host runs on it, and what to tell the user. */
export const MIN_RUNTIME_MAJOR = 8;
/** winget package ids confirmed on learn.microsoft.com/dotnet/core/install/windows (8–11). Newer majors show the download page only. */
const VERIFIED_WINGET = new Set([8, 9, 10, 11]);

export const downloadUrl = (major: number): string => `https://dotnet.microsoft.com/download/dotnet/${major}.0`;

export function runtimeHelp(major?: number): HostHelp {
  const m = major && major >= MIN_RUNTIME_MAJOR ? Math.floor(major) : MIN_RUNTIME_MAJOR;
  return VERIFIED_WINGET.has(m) ? { command: `winget install Microsoft.DotNet.DesktopRuntime.${m}`, url: downloadUrl(m) } : { url: downloadUrl(m) };
}

/** Message of the "runtime missing" card: TFM driven when the project is known, the generic text otherwise. */
export function runtimeMessage(major?: number): string {
  if (!major || major < MIN_RUNTIME_MAJOR) return RUNTIME_MESSAGE;
  return `The XAML preview host needs the .NET ${major} Desktop Runtime (x64) — this project targets net${major}.0-windows. Install it and press “Restart host”.`;
}

export interface RuntimeVerdict {
  level: 'ok' | 'older' | 'newer' | 'unknown';
  message?: string;
  help?: HostHelp;
}

/** Host WPF major (from `hello`) against the WPF major of the project that owns the previewed file (W2's `resolveWpfMajorFor`). */
export function compareRuntime(hostMajor: number | undefined, projectMajor: number | undefined): RuntimeVerdict {
  if (!hostMajor || !projectMajor) return { level: 'unknown' };
  if (hostMajor < projectMajor) {
    return {
      level: 'older',
      message: `Preview runs on WPF ${hostMajor} but this project targets net${projectMajor}.0-windows: newer XAML features may render differently or fail.`,
      help: runtimeHelp(projectMajor),
    };
  }
  if (hostMajor > projectMajor) {
    return { level: 'newer', message: `Preview runs on WPF ${hostMajor}; the project targets net${projectMajor}.0-windows, so features newer than that may render here but fail in the real app.` };
  }
  return { level: 'ok' };
}

export const wpfMajorOfHello = (h: { wpfMajor?: number; wpfVersion?: string }): number | undefined => {
  if (h.wpfMajor && h.wpfMajor > 0) return h.wpfMajor;
  const m = /^(\d+)\./.exec(h.wpfVersion ?? '');
  return m ? Number(m[1]) : undefined;
};

export interface DesktopRuntime { version: string; major: number }

/** Parses `dotnet --list-runtimes` and keeps `Microsoft.WindowsDesktop.App` lines. */
export function parseDesktopRuntimes(text: string): DesktopRuntime[] {
  const out: DesktopRuntime[] = [];
  const re = /^\s*Microsoft\.WindowsDesktop\.App\s+(\d+)\.\d+\.\d+(?:-[\w.]+)?\s+\[/gm;
  const full = /^\s*Microsoft\.WindowsDesktop\.App\s+(\S+)\s+\[/gm;
  const majors: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) majors.push(Number(m[1]));
  let i = 0;
  while ((m = full.exec(text))) out.push({ version: m[1], major: majors[i++] });
  return out.sort((a, b) => b.major - a.major || b.version.localeCompare(a.version));
}

export const highestMajor = (rts: readonly DesktopRuntime[] | null): number | undefined => (rts && rts.length ? Math.max(...rts.map((r) => r.major)) : undefined);
