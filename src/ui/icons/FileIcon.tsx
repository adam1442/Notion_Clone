import { memo } from 'react';
import { basename, extname } from '@/platform/path';
import { SPRITE_SVG, type SymbolId } from './sprite';

const BY_NAME: Record<string, SymbolId> = {
  '.editorconfig': 'editorconfig',
  '.gitignore': 'gitignore',
  '.gitattributes': 'text',
  'nuget.config': 'config',
  'directory.build.props': 'props',
  'directory.build.targets': 'targets',
  'directory.packages.props': 'props',
  'global.json': 'json',
  license: 'config',
};

const BY_EXT: Record<string, SymbolId> = {
  '.cs': 'cs', '.csx': 'cs', '.csproj': 'csproj', '.fsproj': 'fsproj', '.vbproj': 'vbproj', '.sln': 'sln',
  '.slnx': 'slnx', '.props': 'props', '.targets': 'targets', '.json': 'json', '.xml': 'xml', '.xaml': 'xaml',
  '.razor': 'razor', '.cshtml': 'cshtml', '.md': 'md', '.yml': 'yml', '.yaml': 'yml', '.config': 'config',
  '.txt': 'text', '.resx': 'resx', '.http': 'web', '.html': 'web', '.csproj.user': 'config',
};

export function resolveFileIcon(fileName: string): SymbolId {
  const name = basename(fileName).toLowerCase();
  return BY_NAME[name] ?? BY_EXT[extname(name)] ?? 'file';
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
  let id: SymbolId = symbol ?? (name ? resolveFileIcon(name) : 'file');
  if (id === 'folder' && open) id = 'folder-open';
  return (
    <svg className={className ?? 'ki'} width={size} height={size} viewBox="0 0 16 16" aria-hidden focusable="false">
      <use href={`#ki-${id}`} />
    </svg>
  );
});

/** Mount once near the root. */
export function SpriteSheet() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false" dangerouslySetInnerHTML={{ __html: SPRITE_SVG }} />
  );
}
