import { PERMISSIONS, type Permission } from '../api/types';
import { isValidRange, isValidVersion, satisfies } from '../semver';
import { validateContributes } from './contributes';
import {
  CATEGORIES, MANIFEST_SCHEMA, PLUGIN_KINDS, type PluginCategory, type PluginKind, type PluginManifest,
} from './manifestTypes';
import {
  at, isRecord, Issues, packagePathProblem, readBoolean, readString, readStringArray, warnUnknown, type Issue, type Json,
} from './validation';

export const RESERVED_ID_PREFIX = 'kekenik.';
const ID_SEGMENT = /^[a-z0-9][a-z0-9-]*$/;
const RESERVED_SEGMENTS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;
const URL_RE = /^https?:\/\/[^\s]{3,300}$/i;

const KNOWN_KEYS = [
  '$schema', 'schema', 'id', 'name', 'displayName', 'version', 'publisher', 'description', 'kind', 'engines', 'icon', 'readme',
  'license', 'categories', 'keywords', 'repository', 'homepage', 'bugs', 'changelog', 'main', 'activationEvents', 'contributes',
  'permissions', 'extensionDependencies', 'recommendations', 'preview', 'capabilities', 'needsReload', 'core',
];

/** Returns a problem description or null. */
export function pluginIdProblem(id: unknown): string | null {
  if (typeof id !== 'string') return 'must be a string';
  if (id.length < 3 || id.length > 64) return 'must be 3–64 characters long';
  const segments = id.split('.');
  if (segments.length < 2) return 'must have the form "publisher.name"';
  for (const s of segments) {
    if (!ID_SEGMENT.test(s)) return `segment "${s}" must match [a-z0-9][a-z0-9-]*`;
    if (RESERVED_SEGMENTS.test(s)) return `segment "${s}" is a reserved Windows name`;
  }
  return null;
}

const ACTIVATION = [
  /^onStartup$/, /^\*$/, /^onLanguage:[a-z][a-z0-9_-]{0,39}$/, /^onFileExtension:\.[A-Za-z0-9][A-Za-z0-9_+-]{0,19}$/,
  /^onCommand:[A-Za-z][A-Za-z0-9_.-]{1,79}$/, /^onWorkspaceContains:[^\s\\]{1,200}$/, /^onSetting:[A-Za-z][A-Za-z0-9_.-]{0,100}$/,
];

export function isValidActivationEvent(event: string): boolean {
  return ACTIVATION.some((re) => re.test(event));
}

export interface ManifestValidation {
  ok: boolean;
  manifest?: PluginManifest;
  errors: Issue[];
  warnings: Issue[];
}

export interface ManifestOptions {
  /** Built-ins may use the reserved `kekenik.` prefix and the `core` flag; nobody else may. */
  allowBuiltin?: boolean;
}

function validateEngines(raw: unknown, issues: Issues): PluginManifest['engines'] {
  const fallback = { kekenik: '*', api: 1 as const };
  if (!isRecord(raw)) {
    issues.error('engines', 'is required and must be an object like { "kekenik": "^0.0.20", "api": 1 }');
    return fallback;
  }
  const range = readString(raw, 'kekenik', 'engines', issues, { required: true });
  if (range !== undefined && !isValidRange(range)) issues.error('engines.kekenik', `"${range}" is not a valid semver range`);
  if (raw.api !== 1) issues.error('engines.api', 'must be 1 (the only plugin API version this application supports)');
  return { kekenik: range ?? '*', api: 1 };
}

function validatePermissions(raw: Json, kind: PluginKind, issues: Issues): Permission[] {
  const list = readStringArray(raw, 'permissions', '', issues, { max: 20 }) ?? [];
  const known = PERMISSIONS as readonly string[];
  const out: Permission[] = [];
  list.forEach((p, i) => {
    const path = at('permissions', i);
    if (!known.includes(p)) return issues.error(path, `unknown permission "${p}" (known: ${known.join(', ')})`);
    if (kind === 'declarative' && !['ui.statusBar', 'editor.language', 'editor.commands'].includes(p)) {
      return issues.error(path, `declarative plugins cannot request "${p}"`);
    }
    if (kind === 'code' && (p === 'process.spawn' || p === 'network.registry')) {
      return issues.error(path, `"${p}" is reserved for built-in plugins`);
    }
    if (!out.includes(p as Permission)) out.push(p as Permission);
  });
  return out;
}

function validateDependencies(raw: unknown, self: string, issues: Issues): Record<string, string> {
  if (raw === undefined) return {};
  if (!isRecord(raw)) {
    issues.error('extensionDependencies', 'must be an object of { "publisher.name": "<semver range>" }');
    return {};
  }
  const out: Record<string, string> = {};
  for (const [id, range] of Object.entries(raw)) {
    const p = at('extensionDependencies', id);
    if (pluginIdProblem(id)) issues.error(p, `"${id}" is not a valid plugin id`);
    else if (id === self) issues.error(p, 'a plugin cannot depend on itself');
    else if (typeof range !== 'string' || !isValidRange(range)) issues.error(p, 'must be a valid semver range');
    else out[id] = range;
  }
  return out;
}

function validateActivation(raw: Json, kind: PluginKind, hasCommands: boolean, issues: Issues): string[] {
  const events = readStringArray(raw, 'activationEvents', '', issues, { max: 50, itemMax: 240 }) ?? [];
  events.forEach((e, i) => {
    if (!isValidActivationEvent(e)) issues.error(at('activationEvents', i), `"${e}" is not a valid activation event`);
    else if (e === '*') issues.warn(at('activationEvents', i), '"*" activates the plugin at startup for everything; prefer specific events');
  });
  if (kind !== 'declarative' && events.length === 0 && !hasCommands) {
    issues.warn('activationEvents', 'no activation events: the plugin will only run when the user starts it by command');
  }
  return events;
}

/** Validates an unknown JSON value as a plugin manifest. Never throws. */
export function validateManifest(raw: unknown, options: ManifestOptions = {}): ManifestValidation {
  const issues = new Issues();
  const done = (manifest?: PluginManifest): ManifestValidation => ({ ok: issues.ok, manifest: issues.ok ? manifest : undefined, errors: issues.errors, warnings: issues.warnings });
  if (!isRecord(raw)) {
    issues.error('', 'plugin.json must contain a JSON object');
    return done();
  }
  warnUnknown(raw, KNOWN_KEYS, '', issues);
  if (raw.schema !== MANIFEST_SCHEMA) issues.error('schema', `must be ${MANIFEST_SCHEMA}`);

  const kindText = readString(raw, 'kind', '', issues, { required: true });
  let kind: PluginKind = 'declarative';
  if (kindText !== undefined) {
    if ((PLUGIN_KINDS as readonly string[]).includes(kindText)) kind = kindText as PluginKind;
    else issues.error('kind', `must be one of ${PLUGIN_KINDS.join(', ')}`);
  }
  if (kind === 'builtin' && !options.allowBuiltin) issues.error('kind', '"builtin" plugins cannot be installed from a package');

  const id = readString(raw, 'id', '', issues, { required: true }) ?? '';
  const idProblem = id ? pluginIdProblem(id) : null;
  if (idProblem) issues.error('id', idProblem);
  if (id && !idProblem) {
    const reserved = id.startsWith(RESERVED_ID_PREFIX);
    if (reserved && !options.allowBuiltin) issues.error('id', `the prefix "${RESERVED_ID_PREFIX}" is reserved for built-in plugins`);
    if (!reserved && kind === 'builtin') issues.error('id', `built-in plugins must use the "${RESERVED_ID_PREFIX}" prefix`);
  }
  const idName = id.split('.').slice(1).join('.');
  const machineName = readString(raw, 'name', '', issues, { max: 64, pattern: /^[a-z0-9][a-z0-9.-]*$/, patternHint: 'must be lowercase letters, digits, "-" or "."' });
  const displayName = readString(raw, 'displayName', '', issues, { max: 48, min: 1 });
  if (machineName === undefined && displayName === undefined) issues.error('name', 'either "name" or "displayName" is required');
  if (machineName !== undefined && idName && machineName !== idName) issues.warn('name', `differs from the second part of the id ("${idName}")`);

  const version = readString(raw, 'version', '', issues, { required: true });
  if (version !== undefined && !isValidVersion(version)) issues.error('version', `"${version}" is not a strict semantic version (MAJOR.MINOR.PATCH[-pre])`);
  const publisher = readString(raw, 'publisher', '', issues, { required: true, max: 60, min: 1 });
  const description = readString(raw, 'description', '', issues, { required: true, max: 200 });
  const engines = validateEngines(raw.engines, issues);

  const iconPath = readString(raw, 'icon', '', issues, { required: true });
  const readmePath = readString(raw, 'readme', '', issues) ?? 'README.md';
  for (const [key, value, extension] of [['icon', iconPath, /\.(png|svg)$/i], ['readme', readmePath, /\.md$/i], ['changelog', readString(raw, 'changelog', '', issues), /\.md$/i], ['main', readString(raw, 'main', '', issues), /\.js$/i]] as const) {
    if (value === undefined) continue;
    const problem = packagePathProblem(value);
    if (problem) issues.error(key, problem);
    else if (!extension.test(value)) issues.error(key, `must end with ${extension.source.replace(/\\|\$|\(|\)/g, '')}`);
  }
  const main = typeof raw.main === 'string' ? raw.main : undefined;
  if (kind === 'code' && !main) issues.error('main', 'is required for plugins of kind "code"');
  if (kind !== 'code' && main) issues.error('main', `only plugins of kind "code" can have an entry file`);

  for (const key of ['repository', 'homepage', 'bugs'] as const) {
    const v = readString(raw, key, '', issues, { max: 300 });
    if (v !== undefined && !URL_RE.test(v)) issues.error(key, 'must be an http(s) URL');
  }
  const categories = readStringArray(raw, 'categories', '', issues, { max: 5 }) ?? [];
  categories.forEach((c, i) => {
    if (!(CATEGORIES as readonly string[]).includes(c)) issues.error(at('categories', i), `"${c}" is not a known category (${CATEGORIES.join(', ')})`);
  });
  const keywords = readStringArray(raw, 'keywords', '', issues, { max: 10, itemMax: 30 }) ?? [];

  const contributes = validateContributes(raw.contributes, id, kind, issues);
  if (kind === 'declarative' && Object.keys(contributes).length === 0) issues.warn('contributes', 'a declarative plugin without contributions does nothing');
  const hasCommands = (contributes.commands?.length ?? 0) > 0;
  const permissions = validatePermissions(raw, kind, issues);
  const activationEvents = validateActivation(raw, kind, hasCommands, issues);

  const rec = isRecord(raw.recommendations) ? raw.recommendations : {};
  if (raw.recommendations !== undefined && !isRecord(raw.recommendations)) issues.error('recommendations', 'must be an object');
  const fileExtensions = readStringArray(rec, 'fileExtensions', 'recommendations', issues, { max: 20, itemPattern: /^\.[A-Za-z0-9][A-Za-z0-9_+-]{0,19}$/, itemHint: 'must look like ".ext"' }) ?? [];
  const fileNames = readStringArray(rec, 'fileNames', 'recommendations', issues, { max: 20, itemMax: 100 }) ?? [];

  const caps = isRecord(raw.capabilities) ? raw.capabilities : {};
  const untrusted = typeof caps.untrustedWorkspaces === 'string' ? caps.untrustedWorkspaces : 'limited';
  if (!['supported', 'limited', 'unsupported'].includes(untrusted)) issues.error('capabilities.untrustedWorkspaces', 'must be supported, limited or unsupported');

  const core = readBoolean(raw, 'core', '', issues) ?? false;
  if (core && !options.allowBuiltin) issues.error('core', 'only built-in plugins can be "core"');

  const manifest: PluginManifest = {
    schema: 1,
    id,
    name: machineName ?? idName,
    displayName: displayName ?? machineName ?? idName,
    version: version ?? '0.0.0',
    publisher: publisher ?? '',
    description: description ?? '',
    kind,
    engines,
    icon: iconPath ?? '',
    readme: readmePath,
    license: readString(raw, 'license', '', issues, { max: 80 }),
    categories: categories as PluginCategory[],
    keywords,
    repository: typeof raw.repository === 'string' ? raw.repository : undefined,
    homepage: typeof raw.homepage === 'string' ? raw.homepage : undefined,
    bugs: typeof raw.bugs === 'string' ? raw.bugs : undefined,
    changelog: typeof raw.changelog === 'string' ? raw.changelog : undefined,
    main,
    activationEvents,
    contributes,
    permissions,
    extensionDependencies: validateDependencies(raw.extensionDependencies, id, issues),
    recommendations: { fileExtensions, fileNames },
    preview: readBoolean(raw, 'preview', '', issues) ?? false,
    capabilities: { untrustedWorkspaces: untrusted as PluginManifest['capabilities']['untrustedWorkspaces'] },
    needsReload: readBoolean(raw, 'needsReload', '', issues) ?? false,
    core,
  };
  return done(manifest);
}

/** Engine compatibility against the running application. */
export function isCompatible(manifest: PluginManifest, appVersion: string): boolean {
  return manifest.engines.api === 1 && satisfies(appVersion, manifest.engines.kekenik);
}
