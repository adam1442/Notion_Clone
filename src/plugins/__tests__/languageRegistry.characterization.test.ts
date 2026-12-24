import { describe, expect, it } from 'vitest';
import { LANGUAGES, languageIdForPath, languageInfo } from '@/features/editor/languages/languageRegistry';

/** Pins the behaviour of the language registry as it was BEFORE it became dynamic. These must never change. */
describe('languageRegistry (characterization of built-in behaviour)', () => {
  it.each([
    ['C:/p/Program.cs', 'csharp'],
    ['C:/p/script.csx', 'csharp'],
    ['C:/p/build.cake', 'csharp'],
    ['C:/p/Index.razor', 'razor'],
    ['C:/p/Page.CSHTML', 'razor'],
    ['C:/p/MainWindow.xaml', 'xaml'],
    ['C:/p/App.axaml', 'xml'],
    ['C:/p/App.csproj', 'msbuild'],
    ['C:/p/Directory.Build.props', 'msbuild'],
    ['C:/p/Directory.Packages.props', 'msbuild'],
    ['C:/p/nuget.config', 'xml'],
    ['C:/p/web.config', 'xml'],
    ['C:/p/launchSettings.json', 'json'],
    ['C:/p/a.slnx', 'xml'],
    ['C:/p/a.sln', 'sln'],
    ['C:/p/.editorconfig', 'editorconfig'],
    ['C:/p/.gitignore', 'gitignore'],
    ['C:/p/.gitattributes', 'gitignore'],
    ['C:/p/Dockerfile', 'dockerfile'],
    ['C:/p/Dockerfile.dev', 'dockerfile'],
    ['C:/p/dockerfile.prod', 'dockerfile'],
    ['C:/p/readme.MD', 'markdown'],
    ['C:/p/a.yml', 'yaml'],
    ['C:/p/a.ps1', 'powershell'],
    ['C:/p/a.CMD', 'bat'],
    ['C:/p/a.sh', 'shell'],
    ['C:/p/a.tsx', 'typescript'],
    ['C:/p/a.mjs', 'javascript'],
    ['C:/p/a.htm', 'html'],
    ['C:/p/noextension', 'plaintext'],
    ['C:/p/archive.xyz', 'plaintext'],
    ['C:/p/سلام.cs', 'csharp'],
    ['C:/p/پروژه/فایل.json', 'json'],
    ['C:\\p\\Win.cs', 'csharp'],
  ])('%s → %s', (path, expected) => {
    expect(languageIdForPath(path)).toBe(expected);
  });

  it('lists the 22 built-in languages in the documented order', () => {
    expect(LANGUAGES.map((l) => l.id)).toEqual([
      'csharp', 'razor', 'xaml', 'xml', 'msbuild', 'json', 'markdown', 'yaml', 'sln', 'editorconfig', 'gitignore', 'ini',
      'powershell', 'bat', 'shell', 'sql', 'html', 'css', 'javascript', 'typescript', 'dockerfile', 'plaintext',
    ]);
  });

  it('languageInfo returns the entry, or a neutral fallback for unknown ids', () => {
    expect(languageInfo('csharp')).toEqual({ id: 'csharp', label: 'C#', iconName: 'a.cs' });
    expect(languageInfo('nope')).toEqual({ id: 'nope', label: 'nope', iconName: 'a.txt' });
  });
});
