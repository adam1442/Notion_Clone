import type { SettingDefinition } from '@/features/settings/types';

const PAGE = ['Languages & Frameworks', 'MSBuild & Projects'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, description: string, group: string): SettingDefinition => ({ key, type, default: def, title, description, category: PAGE, scope: 'app', group });

/** Declarative settings of the MSBuild editors (rendered by the settings registry). */
export const MSBUILD_DEFINITIONS: SettingDefinition[] = [
  d('project.openEditorOnDoubleClick', 'boolean', true, 'Open the Project Properties editor on double-click', 'Double-clicking (or pressing Enter on) a project node in the Explorer opens the visual properties editor. Turn off to open the .csproj text instead. “Edit .csproj” stays in the context menu.', 'Project Properties'),
  d('project.confirmBeforeEdit', 'boolean', true, 'Confirm before risky project edits', 'Ask before removing packages/references and before writing a value that overrides an inherited one (Directory.Build.props).', 'Project Properties'),
  d('project.showProvenance', 'boolean', true, 'Show where a property value comes from', 'Badges next to each field: this file, Directory.Build.props, SDK default or a conditional group.', 'Project Properties'),
  d('msbuild.intellisense', 'boolean', true, 'IntelliSense in .csproj / .props / .targets', 'Completion and hover for properties, items, metadata, TFMs and references.', 'IntelliSense'),
  d('msbuild.diagnostics', 'boolean', true, 'Project file diagnostics', 'Conservative checks: malformed XML, duplicate properties, invalid values, missing TargetFramework, package versions. Off in Power Save Mode and for large files.', 'IntelliSense'),
  d('msbuild.nugetCompletion', 'boolean', true, 'NuGet package id and version completion', 'Searches the configured NuGet sources (debounced 300 ms, cached for the session). Silent when offline. Off in Power Save Mode.', 'IntelliSense'),
  d('msbuild.nugetPrerelease', 'boolean', false, 'Include prerelease package versions', 'Show prerelease versions in package completion and quick fixes.', 'IntelliSense'),
  d('msbuild.hintNullable', 'boolean', true, 'Suggest enabling nullable reference types', 'Shows a hint (with a quick fix) when an SDK project does not set <Nullable>.', 'IntelliSense'),
  d('msbuild.hintUnknownProperties', 'boolean', false, 'Hint on properties that are not in the catalog', 'Off by default: custom properties are normal in MSBuild.', 'IntelliSense'),
];
