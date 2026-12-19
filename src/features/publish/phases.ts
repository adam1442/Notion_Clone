import { dirname, join, normalize } from '@/platform/path';

/** Absolute output folder from the profile's (Windows-style, project-relative) PublishDir. */
export function resolveOutDir(projectPath: string, publishDir: string): string {
  const d = publishDir.replace(/\\/g, '/').trim();
  const abs = /^([A-Za-z]:)?\//.test(d) ? d : join(dirname(projectPath), d);
  return normalize(abs).replace(/\/+$/, '');
}

/** Heuristic phase labels from MSBuild minimal-verbosity output. Progress is indeterminate by nature. */
export function phaseOf(line: string, current: string): string {
  if (/restor/i.test(line)) return current === '' || current.startsWith('Restor') ? 'Restoring packages' : current;
  if (/ILLink|Optimizing assemblies for size/i.test(line)) return 'Trimming';
  if (/ReadyToRun|crossgen/i.test(line)) return 'ReadyToRun compilation';
  if (/bundl/i.test(line)) return 'Bundling single file';
  if (/\s->\s.*[\\/]publish[\\/]?\s*$/i.test(line) || /\s->\s.*[\\/]$/.test(line)) return 'Publishing files';
  if (/\s->\s.*\.(dll|exe)\s*$/i.test(line)) return 'Compiling';
  return current;
}
