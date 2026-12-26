import { STRINGS } from '../strings';

export const RUNTIME_DOWNLOAD_URL = 'https://dotnet.microsoft.com/download/dotnet/8.0';
/** hostfxr exit codes: framework missing, no runtime / host resolution failures. */
const RUNTIME_EXIT_CODES = [-2147450730, -2147450749, -2147450748, 0x80008096, 0x80008083, 0x80008084];

export interface StartFailure { code: 'E_UNSUPPORTED_RUNTIME' | 'E_HOST_EXITED'; message: string; hint: string }

/** Why did the host not start? Same idea as the XAML preview host: runtime missing, blocked by antivirus, or unknown. */
export function classifyStartFailure(exitCode: number | null, stderr: string, detail: string): StartFailure {
  const text = `${stderr}\n${detail}`;
  if ((exitCode !== null && RUNTIME_EXIT_CODES.includes(exitCode)) || /hostfxr|hostpolicy|You must install or update \.NET|framework ['"]?Microsoft\.NETCore\.App|\.NET runtime (was )?not/i.test(text)) {
    return { code: 'E_UNSUPPORTED_RUNTIME', message: STRINGS.host.runtimeMissing, hint: `${STRINGS.host.runtimeHint} ${RUNTIME_DOWNLOAD_URL}` };
  }
  if (/access is denied|os error (5|225)\b|virus|potentially unwanted/i.test(text) || (exitCode !== null && !stderr.trim())) {
    return { code: 'E_HOST_EXITED', message: STRINGS.host.startFailed, hint: STRINGS.host.blockedHint };
  }
  return { code: 'E_HOST_EXITED', message: STRINGS.host.startFailed, hint: '' };
}
