import { ROSLYN_MIN_RUNTIME_MAJOR } from './constants';

/** Major version of the newest `Microsoft.NETCore.App` in `dotnet --list-runtimes` output ("Microsoft.NETCore.App 9.0.1 [C:\...]"). */
export function maxNetCoreRuntimeMajor(runtimes: readonly string[]): number {
  let max = 0;
  for (const l of runtimes) {
    const m = /^Microsoft\.NETCore\.App\s+(\d+)\./.exec(l.trim());
    if (m) max = Math.max(max, Number.parseInt(m[1], 10));
  }
  return max;
}

/** Major version of the newest SDK in `dotnet --list-sdks` output ("9.0.100 [C:\...]"). */
export function maxSdkMajor(sdks: readonly string[]): number {
  return sdks.reduce((max, l) => Math.max(max, Number.parseInt(l, 10) || 0), 0);
}

/**
 * Can the packaged Roslyn language server run? Uses the installed runtimes when they are known; otherwise falls back to the
 * SDK major (an SDK always ships its own runtime). Unknown everything -> false.
 */
export function roslynRuntimeSatisfied(info: { sdks: readonly string[]; runtimes?: readonly string[] }): boolean {
  const rt = info.runtimes && info.runtimes.length > 0 ? maxNetCoreRuntimeMajor(info.runtimes) : 0;
  return Math.max(rt, maxSdkMajor(info.sdks)) >= ROSLYN_MIN_RUNTIME_MAJOR;
}
