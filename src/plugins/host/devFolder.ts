import { join } from '@/platform/path';
import type { FileSystemService } from '@/platform/types';
import { parseJsonFile, validateContents } from '../packaging/contents';
import { validateManifest } from '../packaging/manifest';
import type { PluginManifest } from '../packaging/manifestTypes';
import { Issues, formatIssues } from '../packaging/validation';
import { PluginError } from './types';

const MAX_ENTRIES = 500;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const SKIPPED = new Set(['node_modules', '.git']);

/** Reads an unpacked plugin folder into memory (for validation only; the host later reads files on demand). */
export async function loadFolder(fs: FileSystemService, root: string): Promise<{ manifest: PluginManifest; files: Map<string, Uint8Array> }> {
  const files = new Map<string, Uint8Array>();
  let total = 0;
  const walk = async (dir: string, prefix: string): Promise<void> => {
    for (const entry of await fs.readDir(dir)) {
      if (SKIPPED.has(entry.name)) continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.kind === 'dir') await walk(entry.path, rel);
      else if (entry.kind === 'file') {
        if (files.size >= MAX_ENTRIES) throw new PluginError('invalid-package', `The folder has more than ${MAX_ENTRIES} files`);
        total += entry.size;
        if (total > MAX_TOTAL_BYTES) throw new PluginError('invalid-package', 'The folder is larger than 20 MiB');
        files.set(rel, await fs.readBytes(join(dir, entry.name)));
      }
    }
  };
  await walk(root, '');
  const manifestBytes = files.get('plugin.json');
  if (!manifestBytes) throw new PluginError('invalid-package', 'plugin.json not found in the folder');
  const issues = new Issues();
  const raw = parseJsonFile(manifestBytes, 'plugin.json', issues);
  if (!issues.ok) throw new PluginError('invalid-package', formatIssues(issues.errors));
  const result = validateManifest(raw);
  if (!result.ok || !result.manifest) throw new PluginError('invalid-package', formatIssues(result.errors));
  validateContents(result.manifest, files, issues);
  if (!issues.ok) throw new PluginError('invalid-package', formatIssues(issues.errors));
  return { manifest: result.manifest, files };
}
