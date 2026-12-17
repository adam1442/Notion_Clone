/**
 * Environment of the language-server process (memory discipline for weak machines).
 * Layers, later wins: base opt-outs -> memory limits (only when a cap is set) -> user overrides (`lsp.extraEnv`).
 * Every variable can be overridden or removed from Settings ▸ Language Servers ▸ "Extra environment" (docs/DECISIONS.md D-09B2-3).
 */

/** Always applied: no telemetry/banners, no resident MSBuild nodes. */
export const BASE_SERVER_ENV: Readonly<Record<string, string>> = {
  DOTNET_NOLOGO: '1',
  DOTNET_CLI_TELEMETRY_OPTOUT: '1',
  DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1',
  MSBUILDDISABLENODEREUSE: '1',
  DOTNET_gcServer: '0', // workstation GC: server GC allocates one heap per core
};

const MB = 1024 * 1024;

/** Memory-related GC settings (values are hexadecimal, as the runtime expects, without a 0x prefix). */
export function memoryLimitEnv(memoryCapMb: number): Record<string, string> {
  const env: Record<string, string> = {
    DOTNET_GCConserveMemory: '7', // compact more eagerly (0-9)
    DOTNET_GCgen0MaxBudget: '600000', // 6 MB gen0 budget: small young generation, more (cheap) gen0 GCs
    DOTNET_TieredPGO: '0', // no instrumentation tier: less JIT work and memory
    DOTNET_TC_QuickJitForLoops: '1', // keep quick JIT (+OSR) for methods with loops
  };
  if (memoryCapMb > 0) env.DOTNET_GCHeapHardLimit = Math.round(memoryCapMb * MB).toString(16);
  return env;
}

/** `NAME=value` per line; `#` comments; an empty value (`NAME=`) removes the variable. Invalid lines are ignored. */
export function parseEnvOverrides(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_()]*$/.test(key)) continue;
    out.set(key, line.slice(eq + 1).trim());
  }
  return out;
}

export function buildServerEnv(memoryCapMb: number, overridesText: string): Record<string, string> {
  const env: Record<string, string> = { ...BASE_SERVER_ENV, ...(memoryCapMb > 0 ? memoryLimitEnv(memoryCapMb) : {}) };
  for (const [k, v] of parseEnvOverrides(overridesText)) {
    if (v === '') delete env[k];
    else env[k] = v;
  }
  // Read by the host for its status display (not enforced by the OS).
  env.KEKENIK_LS_MEMORY_CAP_MB = String(Math.max(0, Math.round(memoryCapMb)));
  return env;
}
