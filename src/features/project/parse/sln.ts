import { basename, dirname, extname, join, normalize } from '@/platform/path';
import type { ProjectRef, SolutionFolder, SolutionModel } from '../types';
import { attr, kids, nameOf, parseXml, stripBom } from './xml';

export const SOLUTION_FOLDER_GUID = '2150E333-8FDC-42A3-9474-1A3956D46DE8';

const resolveRel = (baseDir: string, rel: string): string => normalize(join(baseDir, rel.replaceAll('\\', '/')));

/** Classic .sln (text). Tolerates BOM, CRLF/LF, odd spacing and Unicode names. */
export function parseSln(rawText: string, slnPath: string): SolutionModel {
  const text = stripBom(rawText);
  const dir = dirname(slnPath);
  const lines = text.split(/\r?\n/);
  const folders = new Map<string, SolutionFolder>();
  const projects: ProjectRef[] = [];
  const nested: [string, string][] = [];
  const configs: string[] = [];
  const projectRe = /^\s*Project\(\s*"\{([0-9A-Fa-f-]+)\}"\s*\)\s*=\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"\{?([0-9A-Fa-f-]+)\}?"/;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const pm = projectRe.exec(line);
    if (pm) {
      const typeGuid = pm[1].toUpperCase();
      const name = pm[2];
      const rel = pm[3];
      const id = pm[4].toUpperCase();
      if (typeGuid === SOLUTION_FOLDER_GUID) {
        const f: SolutionFolder = { id, name, files: [] };
        i++;
        let inItems = false;
        while (i < lines.length && !/^\s*EndProject\b/.test(lines[i])) {
          if (/^\s*ProjectSection\(SolutionItems\)/.test(lines[i])) inItems = true;
          else if (/^\s*EndProjectSection\b/.test(lines[i])) inItems = false;
          else if (inItems) {
            const eq = lines[i].indexOf('=');
            if (eq > 0) f.files.push(resolveRel(dir, lines[i].slice(0, eq).trim()));
          }
          i++;
        }
        folders.set(id, f);
      } else {
        projects.push({ id, name, path: resolveRel(dir, rel), typeGuid });
      }
    } else if (/^\s*GlobalSection\(NestedProjects\)/.test(line)) {
      i++;
      while (i < lines.length && !/^\s*EndGlobalSection\b/.test(lines[i])) {
        const m = /\{([0-9A-Fa-f-]+)\}\s*=\s*\{([0-9A-Fa-f-]+)\}/.exec(lines[i]);
        if (m) nested.push([m[1].toUpperCase(), m[2].toUpperCase()]);
        i++;
      }
    } else if (/^\s*GlobalSection\(SolutionConfigurationPlatforms\)/.test(line)) {
      i++;
      while (i < lines.length && !/^\s*EndGlobalSection\b/.test(lines[i])) {
        const eq = lines[i].indexOf('=');
        if (eq > 0) {
          const key = lines[i].slice(0, eq).trim();
          if (key && !configs.includes(key)) configs.push(key);
        }
        i++;
      }
    }
    i++;
  }

  for (const [child, parent] of nested) {
    const f = folders.get(child);
    if (f) f.parentId = parent;
    else {
      const p = projects.find((x) => x.id === child);
      if (p) p.folderId = parent;
    }
  }
  return {
    path: slnPath,
    name: basename(slnPath, extname(slnPath)),
    format: 'sln',
    folders: Array.from(folders.values()),
    projects,
    configurations: configs.length ? configs : undefined,
  };
}

/** New XML solution format (.slnx). */
export function parseSlnx(text: string, slnPath: string): SolutionModel {
  const dir = dirname(slnPath);
  const model: SolutionModel = { path: slnPath, name: basename(slnPath, extname(slnPath)), format: 'slnx', folders: [], projects: [] };
  const { doc, error } = parseXml(text);
  if (!doc) throw new Error(error ?? 'Invalid .slnx');
  const root = doc.documentElement;
  const folderIds = new Set<string>();

  const ensureFolder = (fullName: string): string => {
    // "/a/b/" → folders "/a/" and "/a/b/"
    const parts = fullName.split('/').filter(Boolean);
    let acc = '/';
    let parentId: string | undefined;
    for (const p of parts) {
      acc += `${p}/`;
      if (!folderIds.has(acc)) {
        folderIds.add(acc);
        model.folders.push({ id: acc, name: p, parentId, files: [] });
      }
      parentId = acc;
    }
    return parentId ?? '/';
  };

  const walk = (el: Element, folderId: string | undefined, prefix: string): void => {
    for (const c of kids(el)) {
      const n = nameOf(c);
      if (n === 'folder') {
        const raw = attr(c, 'Name') ?? '/';
        const full = raw.startsWith('/') ? raw : `${prefix}${raw}`;
        const id = ensureFolder(full.endsWith('/') ? full : `${full}/`);
        walk(c, id, id);
      } else if (n === 'project') {
        const p = attr(c, 'Path');
        if (!p) continue;
        const abs = resolveRel(dir, p);
        model.projects.push({ id: `slnx:${abs}`, name: basename(abs, extname(abs)), path: abs, folderId });
      } else if (n === 'file') {
        const p = attr(c, 'Path');
        const f = model.folders.find((x) => x.id === folderId);
        if (p && f) f.files.push(resolveRel(dir, p));
      } else if (n === 'configurations') {
        const names = kids(c, 'BuildType').map((b) => attr(b, 'Name')).filter((x): x is string => !!x);
        if (names.length) model.configurations = names;
      }
    }
  };
  walk(root, undefined, '/');
  return model;
}

export interface SolutionFilter {
  solutionPath: string;
  projects: string[];
}

export function parseSlnf(text: string, slnfPath: string): SolutionFilter {
  const json = JSON.parse(stripBom(text)) as { solution?: { path?: string; projects?: string[] } };
  const sol = json.solution;
  if (!sol?.path) throw new Error('Invalid .slnf: missing solution.path');
  return { solutionPath: resolveRel(dirname(slnfPath), sol.path), projects: (sol.projects ?? []).map((p) => p.replaceAll('\\', '/')) };
}

/** Keeps only the listed projects (and the folders that still contain something). */
export function applySolutionFilter(model: SolutionModel, filter: SolutionFilter, slnfPath: string): SolutionModel {
  // .slnf project paths are relative to the *solution* file.
  const solDir = dirname(model.path);
  const keep = new Set(filter.projects.map((p) => resolveRel(solDir, p).toLowerCase()));
  const projects = model.projects.filter((p) => keep.has(p.path.toLowerCase()));
  const used = new Set<string>();
  for (const p of projects) {
    let f = p.folderId;
    while (f && !used.has(f)) {
      used.add(f);
      f = model.folders.find((x) => x.id === f)?.parentId;
    }
  }
  return { ...model, path: slnfPath, name: basename(slnfPath, extname(slnfPath)), format: 'slnf', filterOf: model.path, projects, folders: model.folders.filter((f) => used.has(f.id)) };
}
