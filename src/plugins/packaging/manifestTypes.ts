import type { LanguageRegistration, Permission } from '../api/types';

export const MANIFEST_SCHEMA = 1;

export type PluginKind = 'builtin' | 'declarative' | 'code';
export const PLUGIN_KINDS: readonly PluginKind[] = ['builtin', 'declarative', 'code'];

export const CATEGORIES = ['Languages', 'Snippets', 'Themes', 'Linters', 'Formatters', 'Debuggers', 'Productivity', 'Visualization', 'Other'] as const;
export type PluginCategory = (typeof CATEGORIES)[number];

export type ActivationEvent = string;

export interface ContributedLanguage extends LanguageRegistration {
  /** Markers searched in the first line only (plain substrings). */
  firstLine?: string[];
}
export interface ContributedGrammar {
  language: string;
  /** Package-relative path of a Monarch JSON file. */
  path: string;
}
export interface ContributedLanguageConfiguration {
  language: string;
  path: string;
}
export interface ContributedSnippets {
  language: string;
  path: string;
}
export interface ContributedCommand {
  id: string;
  title: string;
  category?: string;
  /** Tier B: id of an existing host action this command aliases. */
  action?: string;
}
export interface ContributedKeybinding {
  command: string;
  key: string;
  when?: string;
}
export type ConfigurationType = 'boolean' | 'number' | 'string' | 'enum' | 'array';
export interface ConfigurationProperty {
  type: ConfigurationType;
  default: unknown;
  description: string;
  title?: string;
  enum?: string[];
  enumDescriptions?: string[];
  minimum?: number;
  maximum?: number;
  scope?: 'app' | 'workspace';
}
export interface ContributedConfiguration {
  title?: string;
  properties: Record<string, ConfigurationProperty>;
}
export interface ContributedSemanticTokenType {
  id: string;
  description?: string;
  superType?: string;
}
export interface ContributedSemanticTokenScopes {
  language?: string;
  /** `tokenType` or `tokenType.modifier` → TextMate-like scopes (used for theme fallback). */
  scopes: Record<string, string[]>;
}
export interface ContributedStatusBarItem {
  id: string;
  text: string;
  tooltip?: string;
  command?: string;
  alignment?: 'left' | 'right';
  priority?: number;
  /** Only shown while the active document has this language. */
  language?: string;
}
export interface ContributedFileIcon {
  extensions?: string[];
  filenames?: string[];
  /** Name of a built-in sprite icon … */
  iconName?: string;
  /** … or an inline, sanitized SVG. */
  svg?: string;
}

export interface Contributes {
  languages?: ContributedLanguage[];
  grammars?: ContributedGrammar[];
  languageConfigurations?: ContributedLanguageConfiguration[];
  snippets?: ContributedSnippets[];
  commands?: ContributedCommand[];
  keybindings?: ContributedKeybinding[];
  configuration?: ContributedConfiguration;
  semanticTokenTypes?: ContributedSemanticTokenType[];
  semanticTokenScopes?: ContributedSemanticTokenScopes[];
  statusBarItems?: ContributedStatusBarItem[];
  fileIcons?: ContributedFileIcon[];
}

export const CONTRIBUTION_POINTS: readonly (keyof Contributes)[] = [
  'languages', 'grammars', 'languageConfigurations', 'snippets', 'commands', 'keybindings', 'configuration',
  'semanticTokenTypes', 'semanticTokenScopes', 'statusBarItems', 'fileIcons',
];

export interface PluginManifest {
  schema: 1;
  id: string;
  /** Machine name (second id segment unless given). */
  name: string;
  /** Human readable, ≤ 48 chars. */
  displayName: string;
  version: string;
  publisher: string;
  description: string;
  kind: PluginKind;
  engines: { kekenik: string; api: 1 };
  icon: string;
  readme: string;
  license?: string;
  categories: PluginCategory[];
  keywords: string[];
  repository?: string;
  homepage?: string;
  bugs?: string;
  changelog?: string;
  /** Tier C entry file (package-relative). */
  main?: string;
  activationEvents: ActivationEvent[];
  contributes: Contributes;
  permissions: Permission[];
  extensionDependencies: Record<string, string>;
  recommendations: { fileExtensions: string[]; fileNames: string[] };
  preview: boolean;
  capabilities: { untrustedWorkspaces: 'supported' | 'limited' | 'unsupported' };
  /** The plugin contributes things the registries cannot remove at runtime. */
  needsReload: boolean;
  /** Built-ins only: part of the safe-mode set. */
  core: boolean;
}
