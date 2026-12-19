# MSBuild editing, Project Properties, .csproj IntelliSense, launchSettings.json (agent 22)

## Layout
```
src/features/project/msbuildxml/   scan.ts (range-preserving XML scanner) · format.ts (EOL/indent/diff helpers)
                                   editor.ts (MsbuildXmlEditor) · io.ts (the one write path) · provenance.ts
                                   catalog/ (properties ~210, items+metadata, value lists) · settings.ts · lazy.ts
                                   lang/ (monarch, context, analyze, completion, hover, packages, host, cpmActions)
src/features/project/launch/       jsonEdit.ts (tolerant JSONC scanner + minimal-diff edits) · schema.ts · jsonHost.ts
src/features/project/properties/   fields.ts (declarative pages) · store.ts · PropertiesPanel.tsx · pages.tsx · LaunchPage.tsx · register.ts
scripts/msbuild-xml-checks.ts      node scripts/run-ts-check.mjs scripts/msbuild-xml-checks.ts   (47 checks)
```
## Safe edits (MsbuildXmlEditor)
* Works on the scanner's ranges, never re-serialises. Comments, attribute order, spacing inside tags, indentation (spaces/tabs, detected from the first child of `<Project>`), EOL (CRLF/LF, majority), BOM and Persian text stay byte-identical outside the edit.
* `setProperty/removeProperty(name, {condition?})` touch only **unconditional** PropertyGroups (no `Condition` on group or element, no `Label`). A property that exists only in a conditional group is *not* edited; a new unconditional one is added instead. `condition` targets the group with exactly that Condition (created when missing). Empty groups are removed with one adjacent blank line.
* `addItem/removeItem/updateItem` for PackageReference, ProjectReference, FrameworkReference, Using, Compile, Resource, None … Metadata stays an attribute when it already is one (or is a well-known attribute: Version, PrivateAssets…), otherwise a child element; self-closing items are expanded when a child element is needed.
* Malformed XML → every edit returns `{ok:false, error}`; nothing is written.
## Write path (`io.ts`)
Local History snapshot (`historyHooks.beforeOperation`) → if the file is open: minimal `pushEditOperations` on the Monaco model (undoable); saved with `saveDoc(raw)` only when the buffer was clean, otherwise left dirty (toast) → otherwise bytes written with BOM kept (UTF-16 files are refused) → `reloadProject`. NuGet add/update/remove go through the existing `NuGetService` (CPM-aware, restores) with a snapshot of the project and Directory.Packages.props first.
## Provenance
`provenance.ts` reads this file, the nearest `Directory.Build.props` (and files it chains to via `GetPathOfFileAbove`), catalog defaults. Badges: *this file / from Directory.Build.props (Override here) / SDK default / conditional (not editable here)*. Approximation only: no property functions, no `Exists()`.
## IntelliSense (language id `msbuild`)
`.csproj .vbproj .fsproj .props .targets .projitems` + Directory.Build.* / Directory.Packages.props. Own Monarch grammar (XML + `$()`/`@()`/`%()`), providers load lazily on the first msbuild model (`lazy.ts`). Completion: tags per parent, attributes, `Sdk`, conditions, `$(Prop)`/`@(Item)`, property values (bool/enum/TFMs from installed SDKs incl. -windows variants/RIDs/LangVersion), metadata values, relative paths and solution projects for `Include`, NuGet ids (`searchPackageIds`, 300 ms debounce, cancel token, 5-min bounded cache) and versions (flat container, latest stable highlighted). Offline → one grey hint item, no errors. Hover: property/item/metadata docs, evaluated `$(Prop)` (project model first), package info. Diagnostics (`lang/analyze.ts`, pure): XML errors, root, duplicate property, invalid bool/enum values, missing TargetFramework(s) (inherited ones respected), PackageReference without Version (CPM off), Version with CPM on (NU1008), unknown `Microsoft.NET.Sdk.*`, UseWPF/UseWindowsForms without `-windows`, Nullable hint; unknown properties only when `msbuild.hintUnknownProperties`. Quick fixes: change value, add Nullable/TargetFramework, add Version, Update package to latest, Version→VersionOverride, Move version to Directory.Packages.props.
## launchSettings.json / global.json
`LaunchPage` (page “Launch Profiles” in the properties tool window, also `project.editLaunchSettings`): list/add/duplicate/rename/reorder/remove profiles, fields per profile, env-var table, raw JSON toggle (validated before applying), Open in editor. Edits are `setJsonProperty/removeJsonProperty/moveJsonProperty` minimal diffs (comments, trailing commas, indentation survive). IIS-based profiles are read-only. The project is reloaded after each write, so the run-configuration system (which derives configs from the project model) sees the new profiles. Schema completion/hover: `launch/schema.ts` + `jsonHost.ts`, registered on the stock `json` language but only answers for files named launchSettings.json/global.json (SDK versions from `DotnetService.info()`).
## Settings / actions
`project.openEditorOnDoubleClick`, `project.confirmBeforeEdit`, `project.showProvenance`, `msbuild.intellisense|diagnostics|nugetCompletion|nugetPrerelease|hintNullable|hintUnknownProperties` (Settings ▸ Languages & Frameworks ▸ MSBuild & Projects). Actions: `project.openProperties` (Alt+Enter while the Explorer is focused; Explorer ▸ Properties…, double-click/Enter on a project; Tools menu), `project.editLaunchSettings`, `project.openPropertiesTool`.
## Limits
Provenance is approximate; items page lists explicit items only (SDK globs are not expanded); legacy (non-SDK) projects get the generic property/item editing but no legacy-specific pages; Directory.Packages.props edits for CPM go through NuGetService.
