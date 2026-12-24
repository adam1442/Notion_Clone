import { memo, useMemo, useSyncExternalStore } from 'react';
import { basename, extname } from '@/platform/path';
import { fileIconsVersion, lookupFileIcon, subscribeFileIcons } from '@/plugins/fileIcons';
import { buildSprite, iconSymbolId } from './iconRegistry';
import { useIconTheme } from './iconTheme';
import { symbolKey, type SymbolId } from './sprite';

const BY_NAME: Record<string, SymbolId> = {
  '.editorconfig': 'editorconfig',
  '.gitignore': 'gitignore',
  '.dockerignore': 'gitignore',
  '.gitattributes': 'text',
  'nuget.config': 'config',
  'directory.build.props': 'props',
  'directory.build.targets': 'targets',
  'directory.packages.props': 'props',
  'global.json': 'json',
  license: 'editorconfig',
};

const BY_EXT: Record<string, SymbolId> = {
  '.cs': 'cs', '.csx': 'cs', '.csproj': 'csproj', '.fsproj': 'fsproj', '.vbproj': 'vbproj', '.sln': 'sln',
  '.slnx': 'slnx', '.props': 'props', '.targets': 'targets', '.json': 'json', '.xml': 'xml', '.xaml': 'xaml',
  '.razor': 'razor', '.cshtml': 'cshtml', '.md': 'md', '.yml': 'yml', '.yaml': 'yml', '.config': 'config',
  '.txt': 'text', '.resx': 'resx', '.http': 'web', '.html': 'web', '.csproj.user': 'config', '.user': 'config',
  '.editorconfig': 'editorconfig', '.log': 'text', '.gitignore': 'gitignore',
};

export function resolveFileIcon(fileName: string): SymbolId {
  const name = basename(fileName).toLowerCase();
  const ext = extname(name);
  return (Object.hasOwn(BY_NAME, name) ? BY_NAME[name] : undefined) ?? (Object.hasOwn(BY_EXT, ext) ? BY_EXT[ext] : undefined) ?? 'file';
}

export interface FileIconProps {
  /** File name or full path; resolved by exact name, then extension. */
  name?: string;
  /** Explicit symbol (folders, projects, code symbols). Wins over `name`. */
  symbol?: SymbolId;
  /** Only meaningful for `symbol="folder"`. */
  open?: boolean;
  size?: number;
  className?: string;
}

export const FileIcon = memo(function FileIcon({ name, symbol, open, size = 16, className }: FileIconProps) {
  useSyncExternalStore(subscribeFileIcons, fileIconsVersion, fileIconsVersion);
  let id: string = symbol ?? (name ? resolveFileIcon(name) : 'file');
  // A plugin's icon only applies to files the built-in set does not know.
  const contributed = !symbol && name && id === 'file' ? lookupFileIcon(basename(name))?.svg : undefined;
  if (contributed) return <img className={className ?? 'ki'} width={size} height={size} alt="" aria-hidden src={`data:image/svg+xml,${encodeURIComponent(contributed)}`} />;
  if (id === 'folder' && open) id = 'folder-open';
  return (
    <svg className={className ?? 'ki'} width={size} height={size} viewBox="0 0 16 16" aria-hidden focusable="false">
      <use href={`#${iconSymbolId(symbolKey(id))}`} />
    </svg>
  );
});

/** Mount once near the root: holds every icon of the active variant as a `<symbol>`. */
export function SpriteSheet() {
  const variant = useIconTheme((s) => s.variant);
  const colorMap = useIconTheme((s) => s.colorMap);
  const html = useMemo(() => buildSprite(variant, colorMap), [variant, colorMap]);
  return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false" dangerouslySetInnerHTML={{ __html: html }} />;
}
