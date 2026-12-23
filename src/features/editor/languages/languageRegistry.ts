import { basename, extname } from '@/platform/path';
import { installedLanguageIdForExtension, installedLanguageInfo } from '@/plugins/packages/store';

export interface LanguageInfo {
  id: string;
  label: string;
  /** File name used to pick a sprite icon in `FileIcon`. */
  iconName: string;
}

/** Languages the editor can switch to by hand (status bar menu). */
export const LANGUAGES: readonly LanguageInfo[] = [
  { id: 'csharp', label: 'C#', iconName: 'a.cs' },
  { id: 'razor', label: 'Razor', iconName: 'a.razor' },
  { id: 'xaml', label: 'XAML', iconName: 'a.xaml' },
  { id: 'xml', label: 'XML', iconName: 'a.xml' },
  { id: 'msbuild', label: 'MSBuild', iconName: 'a.csproj' },
  { id: 'json', label: 'JSON', iconName: 'a.json' },
  { id: 'markdown', label: 'Markdown', iconName: 'a.md' },
  { id: 'yaml', label: 'YAML', iconName: 'a.yml' },
  { id: 'sln', label: 'Solution', iconName: 'a.sln' },
  { id: 'editorconfig', label: 'EditorConfig', iconName: '.editorconfig' },
  { id: 'gitignore', label: 'Ignore file', iconName: '.gitignore' },
  { id: 'ini', label: 'INI', iconName: 'a.ini' },
  { id: 'powershell', label: 'PowerShell', iconName: 'a.ps1' },
  { id: 'bat', label: 'Batch', iconName: 'a.bat' },
  { id: 'shell', label: 'Shell', iconName: 'a.sh' },
  { id: 'sql', label: 'SQL', iconName: 'a.sql' },
  { id: 'html', label: 'HTML', iconName: 'a.html' },
  { id: 'css', label: 'CSS', iconName: 'a.css' },
  { id: 'javascript', label: 'JavaScript', iconName: 'a.js' },
  { id: 'typescript', label: 'TypeScript', iconName: 'a.ts' },
  { id: 'dockerfile', label: 'Dockerfile', iconName: 'Dockerfile' },
  { id: 'glsl', label: 'GLSL Shader', iconName: 'a.glsl' },
  { id: 'plaintext', label: 'Plain text', iconName: 'a.txt' },
];

const BY_ID = new Map(LANGUAGES.map((l) => [l.id, l]));

const BY_EXT: Record<string, string> = {
  '.cs': 'csharp', '.csx': 'csharp', '.cake': 'csharp',
  '.razor': 'razor', '.cshtml': 'razor', '.vbhtml': 'razor',
  '.xml': 'xml', '.xaml': 'xaml', // .axaml (Avalonia) stays generic XML; the status bar shows a banner
  '.axaml': 'xml', '.csproj': 'msbuild', '.fsproj': 'msbuild', '.vbproj': 'msbuild', '.props': 'msbuild', '.projitems': 'msbuild',
  '.targets': 'msbuild', '.slnx': 'xml', '.config': 'xml', '.resx': 'xml', '.xsd': 'xml', '.xsl': 'xml', '.xslt': 'xml',
  '.svg': 'xml', '.nuspec': 'xml', '.ruleset': 'xml', '.manifest': 'xml', '.plist': 'xml', '.user': 'xml',
  '.sln': 'sln',
  '.json': 'json', '.jsonc': 'json', '.json5': 'json', '.webmanifest': 'json', '.code-workspace': 'json',
  '.md': 'markdown', '.markdown': 'markdown',
  '.yml': 'yaml', '.yaml': 'yaml',
  '.ini': 'ini', '.cfg': 'ini', '.conf': 'ini', '.properties': 'ini', '.editorconfig': 'editorconfig',
  '.gitignore': 'gitignore', '.dockerignore': 'gitignore',
  '.ps1': 'powershell', '.psm1': 'powershell', '.psd1': 'powershell',
  '.bat': 'bat', '.cmd': 'bat',
  '.sh': 'shell', '.bash': 'shell', '.zsh': 'shell',
  '.sql': 'sql',
  '.html': 'html', '.htm': 'html',
  '.css': 'css',
  '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascript',
  '.ts': 'typescript', '.tsx': 'typescript', '.mts': 'typescript',
  '.glsl': 'glsl', '.vert': 'glsl', '.frag': 'glsl', '.com': 'glsl', '.geo': 'glsl',
  '.geom': 'glsl', '.tesc': 'glsl', '.tese': 'glsl', '.comp': 'glsl',
};

const BY_NAME: Record<string, string> = {
  '.editorconfig': 'editorconfig',
  '.gitignore': 'gitignore',
  '.gitattributes': 'gitignore',
  '.dockerignore': 'gitignore',
  dockerfile: 'dockerfile',
  'launchsettings.json': 'json',
  'nuget.config': 'xml',
  'directory.build.props': 'msbuild',
  'directory.build.targets': 'msbuild',
  'directory.packages.props': 'msbuild',
};

/** Maps a path to a language id (filename first, then extension). */
export function languageIdForPath(path: string): string {
  const name = basename(path).toLowerCase();
  if (BY_NAME[name]) return BY_NAME[name];
  if (name.startsWith('dockerfile')) return 'dockerfile';
  const extension = extname(name);
  return BY_EXT[extension] ?? installedLanguageIdForExtension(extension) ?? 'plaintext';
}

export function languageInfo(id: string): LanguageInfo {
  return BY_ID.get(id) ?? installedLanguageInfo(id) ?? { id, label: id, iconName: 'a.txt' };
}
