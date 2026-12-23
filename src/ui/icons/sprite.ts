/**
 * Logical file / project / code-symbol ids → JetBrains Rider icons (see `iconRegistry.ts`).
 * The ids are stable API (`FileIcon symbol="…"`); the artwork behind them is the icon set in `src/assets/icons`.
 */
export const SYMBOL_MAP = {
  // files
  file: 'custom/File',
  text: 'Ide/TextDocument',
  resx: 'PsiResx/ResxFile',
  cs: 'PsiCSharp/Csharp',
  csproj: 'ProjectModel/CsharpProject',
  fsproj: 'ProjectModel/FsharpProject',
  vbproj: 'ProjectModel/VbasicProject',
  sln: 'custom/Solution',
  slnx: 'custom/SolutionX',
  props: 'custom/Props',
  targets: 'ProjectModel/ProjectTargetFile',
  json: 'PsiJavaScript/Json',
  xml: 'PsiXml/XmlFile',
  xaml: 'PsiXaml/XamlFile',
  razor: 'PsiRazor/Razor',
  cshtml: 'PsiRazorCSharp/RazorCS',
  md: 'custom/Markdown',
  yml: 'custom/Yaml',
  config: 'custom/Config',
  editorconfig: 'ProjectModel/ProjectPropertiesFile',
  gitignore: 'custom/GitIgnore',
  web: 'Ide/Html',
  // folders & projects
  folder: 'ProjectModel/Folder',
  'folder-open': 'ProjectModel/Folder',
  'folder-src': 'custom/FolderSource',
  'folder-test': 'custom/FolderTests',
  'folder-web': 'ProjectModel/FolderWWWRootClosed',
  'project-cs': 'ProjectModel/CsharpProject',
  'project-web': 'ProjectModel/CsharpProject',
  'project-ref': 'ProjectModel/DependentProject',
  'solution-folder': 'ProjectModel/SolutionFolder',
  // solution-explorer pseudo nodes
  dependencies: 'Common/CompositeElement',
  frameworks: 'ProjectModel/FrameworkFolder',
  framework: 'ProjectModel/FrameworkRef',
  packages: 'ProjectModel/NuGet',
  package: 'ProjectModel/NuGet',
  projects: 'ProjectModel/Projects',
  generated: 'ProjectModel/SourceGenerator',
  'missing-file': 'ProjectModel/MissingFile',
  // code symbols
  namespace: 'PsiSymbols/Namespace',
  class: 'PsiSymbols/Class',
  interface: 'PsiSymbols/Interface',
  struct: 'PsiSymbols/Struct',
  enum: 'PsiSymbols/Enum',
  enummember: 'PsiSymbols/EnumMember',
  record: 'PsiSymbols/Class',
  delegate: 'PsiSymbols/Delegate',
  method: 'PsiSymbols/Method',
  constructor: 'PsiSymbols/Constructor',
  property: 'PsiSymbols/Property',
  field: 'PsiSymbols/Field',
  event: 'PsiSymbols/Event',
  constant: 'PsiSymbols/Const',
  variable: 'PsiSymbols/Variable',
  parameter: 'PsiSymbols/Parameter',
  typeparameter: 'PsiSymbols/Typeparameter',
  operator: 'PsiSymbols/Operator',
  keyword: 'PsiSymbols/Keyword',
} as const satisfies Record<string, string>;

export type SymbolId = keyof typeof SYMBOL_MAP;

export const FALLBACK_SYMBOL = 'custom/File';
export const symbolKey = (id: string): string => (SYMBOL_MAP as Record<string, string>)[id] ?? FALLBACK_SYMBOL;
