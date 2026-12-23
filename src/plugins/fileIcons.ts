import type { Disposable } from './api/types';
import type { ContributedFileIcon } from './packaging/manifestTypes';

export interface ResolvedFileIcon {
  iconName?: string;
  svg?: string;
}

interface Registration {
  pluginId: string;
  icon: ContributedFileIcon;
}

const registrations: Registration[] = [];

/** Registry of plugin file icons (extension / file name → built-in sprite name or sanitized inline SVG). */
export function registerFileIcons(pluginId: string, icons: readonly ContributedFileIcon[]): Disposable {
  const added = icons.map((icon) => ({ pluginId, icon }));
  registrations.push(...added);
  return {
    dispose() {
      for (const r of added) {
        const i = registrations.indexOf(r);
        if (i >= 0) registrations.splice(i, 1);
      }
    },
  };
}

/** First registration wins (installation order). `fileName` is a base name. */
export function lookupFileIcon(fileName: string): ResolvedFileIcon | undefined {
  const name = fileName.toLowerCase();
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot) : '';
  const hit =
    registrations.find((r) => r.icon.filenames?.some((f) => f.toLowerCase() === name)) ??
    (ext ? registrations.find((r) => r.icon.extensions?.some((e) => e.toLowerCase() === ext)) : undefined);
  return hit ? { iconName: hit.icon.iconName, svg: hit.icon.svg } : undefined;
}
