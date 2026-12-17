# PROJECT SYSTEM, EXPLORER, TEMPLATES (agent 4)

## Layout
```
src/features/project/            pure model + services
  types.ts tfm.ts namespace.ts legacyProjectEdit.ts solutionEdit.ts      (pure, Node-testable)
  parse/{xml,sln,msbuild}.ts      DOMParser XML helpers, .sln/.slnx/.slnf, MSBuild-lite evaluator
  projectLoader.ts                loadProjectModel(path, reader) → ProjectModel (pure given a reader)
  projectService.ts / projectStore.ts / workspaceOpen.ts / session.ts / workspaceWatcher.ts / fileIndex.ts / namespaceService.ts / newItem.ts / dialogs.tsx
  templates/{templates.json,text/**.txt,library.ts,render.ts,types.ts}   editable templates
  dev/{selfTests,selfTestsParse,ProjectDev,hugeWorkspace}               #/dev/project
src/features/explorer/            tree.ts (controller), ExplorerPanel/Row/PackagesView, menus.ts, commands.ts, fileOps.ts, refactor.ts, dialogsUi.tsx, decorations.ts, register.ts
```

## Project model
`WorkspaceDescriptor { kind: solution|project|folder, rootDir, entryPath?, name }`, `SolutionModel`, `ProjectModel` — see `project/types.ts` (adds `dependentUpon`, `usings`, `implicitUsings`, `nullable`, `langVersion`, `error`).
`projectService`: `loadProject(path, force?)` cached by (path, mtime), `loadSolution`, `getProjectForFile(path)` (sync, loaded projects; legacy `..\x.cs` Compile links → owner), `ensureProjectForFile(path, stopAt?)` (walks the disk). `useProjects` store: descriptor, solution, refs, models (filled in the background, one project per tick), startupProject, unloaded.
**Opening** (`workspaceOpen.openWorkspace(path, {asFolder?})`, also used by drop / argv / restore): .sln/.slnx/.slnf → solution; project file → project workspace (root = project dir); directory → *.sln/*.slnx in root → *.csproj/.fsproj/.vbproj in root → one level deeper (`src` first, ≤40 dirs) → folder. Several candidates → chooser dialog with “Open as Folder”. Projects found one level down keep the opened directory as root.

### Parsing limits (documented)
XML via browser `DOMParser` (zero bundle cost, real XML parser, BOM stripped). MSBuild-lite: PropertyGroup/ItemGroup/Import/Choose, conditions with `==`, `!=`, `and`, `or`, `!`, `$(Configuration)`/`$(Platform)` defaults (Debug/AnyCPU); anything else (`Exists()`, property functions `$([…])`, item transforms, wildcards, targets) is unsupported and the containing group is skipped. Directory.Build.props: every ancestor, outermost first (nearest wins). CPM: nearest Directory.Packages.props. TFMs: regex based (`net11.0`, `net99.1`, `net8.0-windows`, `netstandard2.1`, `net48`, `v4.8`) — no version list.

## Namespace algorithm (`namespace.ts`, `namespaceService.computeNamespace(filePath)`)
1. owning project (`ensureProjectForFile`); root = RootNamespace → AssemblyName → project file name, sanitized (dots kept).
2. append folder segments relative to the project dir; `bin`/`obj` skipped at any depth, `Properties` only at the project root.
3. segment sanitizing: invalid chars (space, `-`, `.`, …) → `_`; leading digit (incl. Persian digits) → `_` prefix; reserved keyword → `@` prefix; Unicode letters/ZWNJ kept; NFC.
4. style: `.editorconfig csharp_style_namespace_declarations` (file_scoped*/block_scoped*) wins; else file-scoped iff LangVersion ≥ 10 (or latest/preview) or every TFM is net ≥ 6; else block.
5. usings: template `usings` minus the implicit set (ImplicitUsings by SDK + `<Using>`). No project → workspace folder name is the root namespace.
6. Razor: `@namespace` only when the namespace differs from the Razor default (no ignored folders).

## Templates
`templates.json` (id, title, category, icon, `when{kinds,requiresProject}`, files[{name,text,main,if}], options, usings, fixedName, subdir) + `text/**/*.txt`. Variables `$NAMESPACE$ $CLASS$ $FILE$ $DATE$ $YEAR$ $USER$ $PROJECT$ $TFM$ $TFMVER$ $ROOTNS$ $SDK$`; structural lines `$USINGS$`, `$NS_OPEN$…$NS_CLOSE$`; `#if NAME / #else / #endif` (UPPER_SNAKE names); `$END$` = caret (opened via `EditorService.openFile(path,{line,column})`). Legacy projects: `<Compile Include>` / `Page` / `DependentUpon` inserted text-preservingly (EOL, BOM, indent); toast with Undo (restores csproj and deletes the new files).

## Explorer
Views Solution / File System / Packages (`explorer.*` state in `explorerStore`, per-workspace session in KeyValueStore `workspace:<fnv1a(path)>`, options in `explorer.options`). Lazy: a directory is read on expand; >5 000 entries → “… N more” row (click = filter). File nesting rules in `tree.parentCandidates` + DependentUpon. Hidden names: setting `explorer.hiddenNames` (default bin, obj, .vs, .idea, node_modules, .git). Watcher: one recursive watch (ignore bin/obj/.git/node_modules/.vs/.idea), 150 ms batches → refresh only loaded directories.

### Decoration hook (agent 6)
```ts
import { registerDecorationProvider } from '@/features/explorer/decorations';
registerDecorationProvider({ id: 'git', decorate: (path) => ({ color: 'modified', badge: 'M' }) | undefined, onDidChange: (cb) => unsubscribe });
```
colors: modified added renamed untracked deleted ignored conflict error warning. Diagnostics (agent 3) decorate through the same hook (`worstSeverityForPath`).

### Action ids dispatched (owner implements; Explorer toasts “not available” otherwise)
agent 5: `build.solution build.rebuildSolution build.cleanSolution build.project build.rebuildProject build.cleanProject run.project debug.project terminal.openAt nuget.manage nuget.restore nuget.updatePackage nuget.removePackage project.removeReference` ({projectPath, path/id}); agent 6: `git.addPath git.rollbackPath git.historyPath git.annotatePath diff.compareWith` ({path}); agent 7: `search.findInPath` ({path}); agent 8: `project.newProject` ({solutionDir}); `solution.addExistingProject`.
Registered here: `explorer.locate (Alt+Home) explorer.expandAll explorer.collapseAll explorer.toggleAlwaysSelect explorer.newItem {dir,templateId} explorer.newFolder {dir} project.setStartup {path} project.properties {path} workspace.open {path,asFolder} workspace.openDemo[.slnx|.project|.folder|.choose|.filter]`.

### FileIndexService (agent 7)
`import { fileIndex } from '@/features/project/fileIndex'` → `files()` = paths **relative** to `fileIndex.root` (`absolute(rel)`), `onDidChange`, `ready`/`state` (`useFileIndexState`), cap 300 000 (warns, excludes heavy top-level dirs).
