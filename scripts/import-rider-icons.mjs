// Copies the curated subset of the JetBrains "expui" SVG set into src/assets/icons/rider/<Group>/<Name>[_dark].svg.
// Usage: node scripts/import-rider-icons.mjs <path-to-extracted-icons>/expui
// Every icon exists as <Name>.svg (light theme) and <Name>_dark.svg (dark theme).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = process.argv[2];
if (!src) { console.error('usage: node scripts/import-rider-icons.mjs <icons>/expui'); process.exit(1); }
const dest = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'icons', 'rider');

const SELECTION = {
  Common: 'AddMissing Appearance Behaivior Bulb Cleanup ClearSearch Close CollapseAll Components CompositeElement Copy16x16 Create Debug Delete Down Duplicate Edit Error ExpandAll ExpandableMenuItemTailGlyph Export Filter FindWindow FlagChecked FlagUnchecked Hourglass Ignore Info Inline Left MenuItemCheck Modified More Move Paste16x16 Pin Pointer Properties Question QuickSearch Refresh Remove Right Save Undo Unpin Up View Warning',
  ProjectModel: 'Assemblies Assembly AssemblyReference Certificate CsharpProject CsharpProj CsharpCoreProject FsharpProject Fsharp FsharpScript VbasicProject Folder Directory FolderWWWRootClosed FolderWWWRootOpened FolderWindows FolderAndroid FolderIos FrameworkFolder FrameworkRef FrameworkRefIssue FrameworkRefLock Manifest MauiProject MissingFile MissingFolder NuGet Project ProjectInProgress ProjectProperties ProjectPropertiesFile ProjectTarget ProjectTargetFile Projects SDKs SolutionFolder SharedProject SourceGenerator TargetFramework Unknown UnloadedProject DotNetCore DependentProject SdkModule ShortcutOverlay',
  PsiCSharp: 'Csharp LocalFunction CSharpIndexer CSharpDestructor AllParameters',
  PsiXaml: 'XamlFile XamlResource XamlAttachedProperty XamlAttachedEvent XamlMarkupExtension XamlNamespaceAlias StyleClass',
  PsiXml: 'XmlFile XmlNode',
  PsiRazor: 'Razor',
  PsiRazorCSharp: 'RazorCS',
  PsiResx: 'ResxFile ResxStringValue ResxDataComment',
  PsiJavaScript: 'Js Json',
  Ide: 'Html HtmlDocument TextDocument XmlDocument FolderOpened SearchResults ExportHtml InternalPage',
  Databases: 'SqlFile Query SqlTable Expression Code',
  PsiSymbols: 'Class Interface Struct Enum EnumMember Delegate Method Property Field Event Const Namespace Keyword Constructor Operator Parameter Typeparameter ExtensionMethod LocalConst Variable BaseClass Private Public Protected Internal Other Union TypeDef Syntax Macro Token Reference PropertyWrite AnonymousMethod',
  PsiServices: 'HasImplementations HasOverrides Implements Overrides',
  UnitTesting: 'RunTest RunAll StatusSuccess StatusFailed StatusIgnored StatusAll StatusBroken StatusUnknown TestMethod TestFixture TestFixtureToolWindow TestMethodToolWindow Session Rerun StopTest UnitTestRunner Time NewSession',
  RunMarkers: 'DebugThis RunActions RunThis',
  Services: 'StackTraceExplorerToolWindow TypeHierarchyToolWindow Hierarchy Subtypes Supertypes',
  PsiFeaturesUnsorted: 'AddFolder Analyze Navigate Generate Refactor AutoScrollToSource ExpandHaircomb NavigateToSource',
  EntityFramework: 'EntityFramework',
  LocalHistory: 'Diff',
  TodoItems: 'ToDoItemsPage',
  AssemblyExplorer: 'AssemblyExplorerToolWindow DiffAdded DiffChanged DiffRemoved',
  SolutionAnalysis: 'FinishedErrors FinishedNoErrors ReanalyzeAllFiles SolutionAnalysis',
  GrammarAndSpelling: 'Spelling',
  Bulb: 'YellowBulb RedBulb',
  Debugger: 'SetNextStatement',
  MemoryView: 'ToolwindowMemoryView',
  ExternalSources: 'ExternalSources',
  CallHierarchy: 'CalledArrow CalledByArrow',
};

fs.rmSync(dest, { recursive: true, force: true });
let n = 0; const missing = [];
for (const [group, names] of Object.entries(SELECTION)) {
  fs.mkdirSync(path.join(dest, group), { recursive: true });
  for (const name of names.split(' ')) {
    for (const suffix of ['', '_dark']) {
      const from = path.join(src, group, `${name}${suffix}.svg`);
      if (!fs.existsSync(from)) { missing.push(`${group}/${name}${suffix}`); continue; }
      const svg = fs.readFileSync(from, 'utf8').replace(/<!--[\s\S]*?-->\s*/g, '').trim() + '\n';
      if (!/viewBox="0 0 16 16"/.test(svg)) console.warn('not 16x16:', group, name);
      fs.writeFileSync(path.join(dest, group, `${name}${suffix}.svg`), svg);
      n++;
    }
  }
}
console.log(`copied ${n} files`);
if (missing.length) console.log('missing:', missing.join(', '));
