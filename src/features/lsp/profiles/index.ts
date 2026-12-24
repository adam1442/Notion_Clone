import { csharpLsProfile } from './csharpLs';
import { roslynProfile } from './roslyn';
import type { ServerProfile } from './types';
import type { DotnetInfo } from '../types';
import type { ServerChoice } from '../settings';
import { roslynRuntimeSatisfied } from '../provisioning/runtime';

export { csharpLsProfile, roslynProfile };
export type { ProfileContext, ServerProfile } from './types';

export const PROFILES: Record<ServerProfile['id'], ServerProfile> = { roslyn: roslynProfile, 'csharp-ls': csharpLsProfile };

/** An explicit choice wins; `auto` (and any unknown stored value) picks Roslyn when it can run, otherwise csharp-ls. */
export function chooseProfile(choice: ServerChoice, dotnet: DotnetInfo, roslynPath: string): ServerProfile {
  if (choice === 'roslyn' || choice === 'csharp-ls') return PROFILES[choice];
  // Roslyn LS needs a .NET 10+ runtime (provisioning/constants.ts); an explicitly configured server folder is trusted.
  return dotnet.available && (roslynPath || roslynRuntimeSatisfied(dotnet)) ? roslynProfile : csharpLsProfile;
}
