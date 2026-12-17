import { csharpLsProfile } from './csharpLs';
import { demoProfile } from './demo';
import { roslynProfile } from './roslyn';
import type { ServerProfile } from './types';
import type { DotnetInfo } from '../types';
import type { ServerChoice } from '../settings';
import { roslynRuntimeSatisfied } from '../provisioning/runtime';

export { csharpLsProfile, demoProfile, roslynProfile };
export type { ProfileContext, ServerProfile } from './types';

export const PROFILES: Record<ServerProfile['id'], ServerProfile> = { roslyn: roslynProfile, 'csharp-ls': csharpLsProfile, demo: demoProfile };

/** auto → demo without a native host; otherwise Roslyn when a dotnet SDK exists (or a path is configured), else csharp-ls. */
export function chooseProfile(choice: ServerChoice, nativeLsp: boolean, dotnet: DotnetInfo, roslynPath: string): ServerProfile {
  if (choice !== 'auto') return choice === 'demo' || !nativeLsp ? demoProfile : PROFILES[choice];
  if (!nativeLsp) return demoProfile;
  // Roslyn LS needs a .NET 9+ runtime (provisioning/constants.ts); an explicitly configured server folder is trusted.
  return dotnet.available && (roslynPath || roslynRuntimeSatisfied(dotnet)) ? roslynProfile : csharpLsProfile;
}
