import { platform } from '@/app/services';
import { readFileText, writeFileText } from '@/features/project/msbuildxml/io';
import { projectService } from '@/features/project/projectService';
import { dirname, join } from '@/platform/path';
import { PROFILE_NAME_RE, newProfile, type PublishProfile } from './model';
import { readProfile, writeProfileText } from './pubxml';

export const profilesDir = (projectPath: string): string => join(dirname(projectPath), 'Properties', 'PublishProfiles');
export const profilePath = (projectPath: string, name: string): string => join(profilesDir(projectPath), `${name}.pubxml`);

export async function listProfiles(projectPath: string): Promise<string[]> {
  try {
    const es = await platform().fs.readDir(profilesDir(projectPath));
    return es.filter((e) => e.kind === 'file' && /\.pubxml$/i.test(e.name)).map((e) => e.name.replace(/\.pubxml$/i, '')).sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

export async function loadProfile(projectPath: string, name: string): Promise<PublishProfile> {
  const project = projectService.getLoaded(projectPath);
  const { text } = await readFileText(profilePath(projectPath, name));
  return readProfile(name, text, project);
}

/** Creates or updates `Properties/PublishProfiles/<name>.pubxml` (format-preserving when the file exists). Returns an error or null. */
export async function saveProfile(projectPath: string, p: PublishProfile): Promise<string | null> {
  if (!PROFILE_NAME_RE.test(p.name)) return 'Profile names may contain letters, digits, space, dot, dash and underscore.';
  const path = profilePath(projectPath, p.name);
  const fs = platform().fs;
  const exists = !!(await fs.stat(path));
  const cur = exists ? (await readFileText(path)).text : null;
  const r = writeProfileText(cur, p);
  if (r.error) return r.error;
  if (!exists) {
    await fs.mkdir(profilesDir(projectPath), true);
    await fs.writeBytes(path, new TextEncoder().encode(r.text), { atomic: true });
    return null;
  }
  return writeFileText(path, r.text, 'Edit publish profile');
}

export async function deleteProfile(projectPath: string, name: string): Promise<void> {
  const path = profilePath(projectPath, name);
  const { historyHooks } = await import('@/features/history/hooks');
  await historyHooks.beforeDelete([path]);
  await platform().fs.remove(path, { toTrash: true }).catch(() => platform().fs.remove(path));
}

export async function renameProfile(projectPath: string, from: string, to: string): Promise<string | null> {
  if (!PROFILE_NAME_RE.test(to)) return 'Invalid profile name.';
  const fs = platform().fs;
  if (await fs.stat(profilePath(projectPath, to))) return `A profile named “${to}” already exists.`;
  await fs.rename(profilePath(projectPath, from), profilePath(projectPath, to));
  return null;
}

export async function duplicateProfile(projectPath: string, from: string, to: string): Promise<string | null> {
  if (!PROFILE_NAME_RE.test(to)) return 'Invalid profile name.';
  const fs = platform().fs;
  if (await fs.stat(profilePath(projectPath, to))) return `A profile named “${to}” already exists.`;
  await fs.copy(profilePath(projectPath, from), profilePath(projectPath, to));
  return null;
}

export const freshProfile = (name: string, projectPath: string): PublishProfile => newProfile(name, projectService.getLoaded(projectPath));
