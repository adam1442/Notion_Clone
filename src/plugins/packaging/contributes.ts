import { checkRegexSource } from './regexGuard';
import { svgProblems } from './images';
import {
  at, isRecord, Issues, packagePathProblem, readNumber, readString, readStringArray, warnUnknown, type Json,
} from './validation';
import { CONTRIBUTION_POINTS, type ConfigurationProperty, type Contributes, type PluginKind } from './manifestTypes';

const LANG_ID = /^[a-z][a-z0-9_-]{0,39}$/;
const COMMAND_ID = /^[A-Za-z][A-Za-z0-9_.-]{1,79}$/;
const EXTENSION = /^\.[A-Za-z0-9][A-Za-z0-9_+-]{0,19}$/;
const FILENAME = /^[^\\/:*?"<>|\u0000-\u001f]{1,100}$/;
const KEY_PART = /^(ctrl|alt|shift|meta|cmd|win)$/i;
const SETTING_KEY = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const TOKEN_TYPE = /^[A-Za-z][A-Za-z0-9]{0,39}$/;

const LIMITS = { languages: 20, items: 200, commands: 100, settings: 100 };

function list(raw: unknown, path: string, issues: Issues, max: number): Json[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) {
    issues.error(path, 'must be an array');
    return [];
  }
  if (raw.length > max) {
    issues.error(path, `must contain at most ${max} entries`);
    return [];
  }
  const out: Json[] = [];
  raw.forEach((item, i) => {
    if (isRecord(item)) out.push(item);
    else issues.error(at(path, i), 'must be an object');
  });
  return out;
}

/** `ctrl+shift+k`, `alt+f2`, chords separated by a space (`ctrl+k ctrl+c`). */
export function isValidKeybinding(key: string): boolean {
  if (key.length > 60) return false;
  return key.split(' ').every((chord) => {
    const parts = chord.split('+');
    const main = parts.pop();
    if (!main || !/^([a-z0-9]|f([1-9]|1\d|2[0-4])|[`\-=[\]\\;',./]|enter|escape|tab|space|backspace|delete|insert|home|end|pageup|pagedown|up|down|left|right)$/i.test(main)) return false;
    return parts.every((p) => KEY_PART.test(p));
  });
}

function pathField(obj: Json, key: string, path: string, issues: Issues, ext: RegExp): string | undefined {
  const value = readString(obj, key, path, issues, { required: true });
  if (value === undefined) return undefined;
  const problem = packagePathProblem(value);
  if (problem) issues.error(at(path, key), problem);
  else if (!ext.test(value)) issues.error(at(path, key), `must end with ${ext.source.replace(/\\|\$/g, '')}`);
  else return value;
  return undefined;
}

function validateLanguages(raw: unknown, issues: Issues): void {
  list(raw, 'contributes.languages', issues, LIMITS.languages).forEach((l, i) => {
    const p = at('contributes.languages', i);
    warnUnknown(l, ['id', 'label', 'aliases', 'extensions', 'filenames', 'firstLine', 'contentSniffer', 'iconName'], p, issues);
    readString(l, 'id', p, issues, { required: true, pattern: LANG_ID, patternHint: 'must match [a-z][a-z0-9_-]{0,39}' });
    readString(l, 'label', p, issues, { max: 48 });
    readString(l, 'iconName', p, issues, { max: 60 });
    readStringArray(l, 'aliases', p, issues, { max: 10, itemMax: 48 });
    readStringArray(l, 'extensions', p, issues, { max: 40, itemPattern: EXTENSION, itemHint: 'must look like ".ext"' });
    readStringArray(l, 'filenames', p, issues, { max: 40, itemPattern: FILENAME, itemHint: 'is not a valid file name' });
    for (const key of ['firstLine', 'contentSniffer']) {
      const markers = readStringArray(l, key, p, issues, { max: 20, itemMax: 80 });
      if (markers?.some((m) => m.length === 0)) issues.error(at(p, key), 'markers must not be empty');
    }
    if (!l.extensions && !l.filenames && !l.firstLine) issues.warn(p, 'declares no extensions, filenames or firstLine markers: files cannot be associated automatically');
  });
}

function validateFileRefs(raw: unknown, name: string, issues: Issues): void {
  list(raw, `contributes.${name}`, issues, LIMITS.items).forEach((g, i) => {
    const p = at(`contributes.${name}`, i);
    warnUnknown(g, ['language', 'path'], p, issues);
    readString(g, 'language', p, issues, { required: true, pattern: LANG_ID, patternHint: 'is not a valid language id' });
    pathField(g, 'path', p, issues, /\.json$/i);
  });
}

function validateCommands(raw: unknown, pluginId: string, kind: PluginKind, issues: Issues): void {
  list(raw, 'contributes.commands', issues, LIMITS.commands).forEach((c, i) => {
    const p = at('contributes.commands', i);
    warnUnknown(c, ['id', 'title', 'category', 'action'], p, issues);
    const id = readString(c, 'id', p, issues, { required: true, pattern: COMMAND_ID, patternHint: 'is not a valid command id' });
    if (id && kind !== 'builtin' && !id.startsWith(`${pluginId}.`)) issues.error(at(p, 'id'), `must start with the plugin id ("${pluginId}.")`);
    readString(c, 'title', p, issues, { required: true, max: 80, min: 1 });
    readString(c, 'category', p, issues, { max: 40 });
    const action = readString(c, 'action', p, issues, { max: 80, pattern: COMMAND_ID, patternHint: 'is not a valid action id' });
    if (kind === 'declarative' && !action) issues.error(p, 'declarative plugins have no code: a command needs an "action" (an existing host action to alias)');
  });
}

function validateKeybindings(raw: unknown, issues: Issues): void {
  list(raw, 'contributes.keybindings', issues, LIMITS.items).forEach((k, i) => {
    const p = at('contributes.keybindings', i);
    warnUnknown(k, ['command', 'key', 'when'], p, issues);
    readString(k, 'command', p, issues, { required: true, pattern: COMMAND_ID });
    const key = readString(k, 'key', p, issues, { required: true });
    if (key !== undefined && !isValidKeybinding(key)) issues.error(at(p, 'key'), `"${key}" is not a valid key combination (example: ctrl+shift+k)`);
    readString(k, 'when', p, issues, { max: 200 });
  });
}

function validateProperty(key: string, raw: unknown, issues: Issues): void {
  const p = at('contributes.configuration.properties', key);
  if (!SETTING_KEY.test(key)) issues.error(p, 'setting keys must match [A-Za-z][A-Za-z0-9_.-]{0,63}');
  if (!isRecord(raw)) return issues.error(p, 'must be an object');
  warnUnknown(raw, ['type', 'default', 'description', 'title', 'enum', 'enumDescriptions', 'minimum', 'maximum', 'scope', 'items'], p, issues);
  const type = readString(raw, 'type', p, issues, { required: true });
  readString(raw, 'description', p, issues, { required: true, max: 300 });
  readString(raw, 'title', p, issues, { max: 80 });
  const scope = readString(raw, 'scope', p, issues);
  if (scope !== undefined && scope !== 'app' && scope !== 'workspace') issues.error(at(p, 'scope'), 'must be "app" or "workspace"');
  const def = raw.default;
  const typeError = (expected: string): void => issues.error(at(p, 'default'), `must be ${expected} to match type "${type}"`);
  switch (type) {
    case 'boolean':
      if (typeof def !== 'boolean') typeError('a boolean');
      break;
    case 'number': {
      if (typeof def !== 'number' || !Number.isFinite(def)) typeError('a number');
      const min = readNumber(raw, 'minimum', p, issues);
      const max = readNumber(raw, 'maximum', p, issues);
      if (min !== undefined && max !== undefined && min > max) issues.error(p, 'minimum must not exceed maximum');
      if (typeof def === 'number' && ((min !== undefined && def < min) || (max !== undefined && def > max))) issues.error(at(p, 'default'), 'is outside minimum/maximum');
      break;
    }
    case 'string':
      if (typeof def !== 'string') typeError('a string');
      break;
    case 'enum': {
      const values = readStringArray(raw, 'enum', p, issues, { max: 50, itemMax: 80 });
      if (!values?.length) issues.error(at(p, 'enum'), 'is required for type "enum" and must not be empty');
      else if (typeof def !== 'string' || !values.includes(def)) issues.error(at(p, 'default'), 'must be one of the enum values');
      break;
    }
    case 'array':
      if (!Array.isArray(def) || !def.every((x) => typeof x === 'string')) typeError('an array of strings');
      else if (def.length > 100) issues.error(at(p, 'default'), 'is too long');
      if (isRecord(raw.items) && raw.items.type !== 'string') issues.error(at(p, 'items'), 'only arrays of strings are supported');
      break;
    default:
      if (type !== undefined) issues.error(at(p, 'type'), 'must be boolean, number, string, enum or array');
  }
}

function validateConfiguration(raw: unknown, issues: Issues): void {
  if (raw === undefined) return;
  if (!isRecord(raw)) return issues.error('contributes.configuration', 'must be an object');
  warnUnknown(raw, ['title', 'properties'], 'contributes.configuration', issues);
  readString(raw, 'title', 'contributes.configuration', issues, { max: 60 });
  if (!isRecord(raw.properties)) return issues.error('contributes.configuration.properties', 'is required and must be an object');
  const keys = Object.keys(raw.properties);
  if (keys.length > LIMITS.settings) return issues.error('contributes.configuration.properties', `must define at most ${LIMITS.settings} settings`);
  for (const key of keys) validateProperty(key, raw.properties[key], issues);
}

function validateSemantic(types: unknown, scopes: unknown, issues: Issues): void {
  list(types, 'contributes.semanticTokenTypes', issues, LIMITS.items).forEach((t, i) => {
    const p = at('contributes.semanticTokenTypes', i);
    warnUnknown(t, ['id', 'description', 'superType'], p, issues);
    readString(t, 'id', p, issues, { required: true, pattern: TOKEN_TYPE, patternHint: 'must match [A-Za-z][A-Za-z0-9]{0,39}' });
    readString(t, 'description', p, issues, { max: 200 });
    readString(t, 'superType', p, issues, { pattern: TOKEN_TYPE });
  });
  list(scopes, 'contributes.semanticTokenScopes', issues, LIMITS.items).forEach((s, i) => {
    const p = at('contributes.semanticTokenScopes', i);
    warnUnknown(s, ['language', 'scopes'], p, issues);
    readString(s, 'language', p, issues, { pattern: LANG_ID });
    if (!isRecord(s.scopes)) return issues.error(at(p, 'scopes'), 'is required and must be an object');
    for (const [selector, value] of Object.entries(s.scopes)) {
      if (!/^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)*$/.test(selector)) issues.error(at(at(p, 'scopes'), selector), 'is not a valid token selector');
      if (!Array.isArray(value) || !value.every((v) => typeof v === 'string' && v.length <= 100)) issues.error(at(at(p, 'scopes'), selector), 'must be an array of scope strings');
    }
  });
}

function validateStatusBar(raw: unknown, issues: Issues): void {
  list(raw, 'contributes.statusBarItems', issues, 20).forEach((s, i) => {
    const p = at('contributes.statusBarItems', i);
    warnUnknown(s, ['id', 'text', 'tooltip', 'command', 'alignment', 'priority', 'language'], p, issues);
    readString(s, 'id', p, issues, { required: true, pattern: COMMAND_ID });
    readString(s, 'text', p, issues, { required: true, max: 60 });
    readString(s, 'tooltip', p, issues, { max: 200 });
    readString(s, 'command', p, issues, { pattern: COMMAND_ID });
    readString(s, 'language', p, issues, { pattern: LANG_ID });
    const alignment = readString(s, 'alignment', p, issues);
    if (alignment !== undefined && alignment !== 'left' && alignment !== 'right') issues.error(at(p, 'alignment'), 'must be "left" or "right"');
    readNumber(s, 'priority', p, issues, { min: -1000, max: 1000 });
  });
}

function validateFileIcons(raw: unknown, issues: Issues): void {
  list(raw, 'contributes.fileIcons', issues, LIMITS.items).forEach((f, i) => {
    const p = at('contributes.fileIcons', i);
    warnUnknown(f, ['extensions', 'filenames', 'iconName', 'svg'], p, issues);
    readStringArray(f, 'extensions', p, issues, { max: 40, itemPattern: EXTENSION, itemHint: 'must look like ".ext"' });
    readStringArray(f, 'filenames', p, issues, { max: 40, itemPattern: FILENAME });
    readString(f, 'iconName', p, issues, { max: 60 });
    const svg = readString(f, 'svg', p, issues, { max: 8000 });
    if (svg !== undefined) for (const problem of svgProblems(svg)) issues.error(at(p, 'svg'), problem);
    if (!f.extensions && !f.filenames) issues.error(p, 'needs "extensions" or "filenames"');
    if (!f.iconName && !f.svg) issues.error(p, 'needs "iconName" or "svg"');
  });
}

/** Validates the `contributes` object (data only; referenced files are checked by `validateContents`). */
export function validateContributes(raw: unknown, pluginId: string, kind: PluginKind, issues: Issues): Contributes {
  if (raw === undefined) return {};
  if (!isRecord(raw)) {
    issues.error('contributes', 'must be an object');
    return {};
  }
  for (const key of Object.keys(raw)) {
    if (!(CONTRIBUTION_POINTS as readonly string[]).includes(key)) issues.warn(at('contributes', key), 'unknown contribution point (ignored)');
  }
  validateLanguages(raw.languages, issues);
  validateFileRefs(raw.grammars, 'grammars', issues);
  validateFileRefs(raw.languageConfigurations, 'languageConfigurations', issues);
  validateFileRefs(raw.snippets, 'snippets', issues);
  validateCommands(raw.commands, pluginId, kind, issues);
  validateKeybindings(raw.keybindings, issues);
  validateConfiguration(raw.configuration, issues);
  validateSemantic(raw.semanticTokenTypes, raw.semanticTokenScopes, issues);
  validateStatusBar(raw.statusBarItems, issues);
  validateFileIcons(raw.fileIcons, issues);
  return raw as Contributes;
}

/* ------------------------------------------------------------------------- referenced data files (grammar, …) */

const MAX_GRAMMAR_RULES = 3000;

/** Collects every regex of a Monarch grammar (after `@name` macro expansion) and validates the structure. */
export function validateMonarchGrammar(grammar: unknown, path: string, issues: Issues): void {
  if (!isRecord(grammar)) return issues.error(path, 'grammar must be a JSON object');
  if (!isRecord(grammar.tokenizer) || !Array.isArray(grammar.tokenizer.root)) return issues.error(at(path, 'tokenizer.root'), 'a Monarch grammar needs tokenizer.root (an array of rules)');
  const macros: Record<string, string> = {};
  for (const [k, v] of Object.entries(grammar)) if (typeof v === 'string' && k !== 'tokenPostfix' && k !== 'defaultToken') macros[k] = v;
  const expand = (src: string, depth = 0): string =>
    depth > 5 ? src : src.replace(/@(\w+)/g, (whole, name: string) => (macros[name] !== undefined ? `(?:${expand(macros[name], depth + 1)})` : whole));
  const flags = grammar.ignoreCase === true ? 'i' : '';
  let count = 0;
  const check = (src: string, where: string): void => {
    const expanded = expand(src);
    // Monarch resolves `@keywords`-style references inside cases; leftover `@x` here are not regex syntax.
    const verdict = checkRegexSource(expanded.replace(/@\w+/g, ''), flags);
    if (!verdict.ok) issues.error(where, `regular expression "${src.slice(0, 60)}" rejected: ${verdict.reason}`);
  };
  for (const [state, rules] of Object.entries(grammar.tokenizer)) {
    if (!Array.isArray(rules)) {
      issues.error(at(at(path, 'tokenizer'), state), 'must be an array of rules');
      continue;
    }
    rules.forEach((rule, i) => {
      if (++count > MAX_GRAMMAR_RULES) return;
      const where = at(at(at(path, 'tokenizer'), state), i);
      if (Array.isArray(rule)) {
        if (typeof rule[0] === 'string') check(rule[0], where);
        else issues.error(where, 'a rule array must start with a regex string');
      } else if (isRecord(rule)) {
        if (typeof rule.include === 'string') return;
        if (typeof rule.regex === 'string') check(rule.regex, where);
        else issues.error(where, 'a rule object needs "regex" or "include"');
      } else {
        issues.error(where, 'must be an array or an object');
      }
    });
  }
  if (count > MAX_GRAMMAR_RULES) issues.error(path, `grammar has more than ${MAX_GRAMMAR_RULES} rules`);
}

export function validateLanguageConfiguration(config: unknown, path: string, issues: Issues): void {
  if (!isRecord(config)) return issues.error(path, 'must be a JSON object');
  const pairList = (key: string): void => {
    const v = config[key];
    if (v === undefined) return;
    if (!Array.isArray(v) || v.length > 40) return issues.error(at(path, key), 'must be an array with at most 40 entries');
    v.forEach((pair, i) => {
      const ok = Array.isArray(pair) ? pair.length === 2 && pair.every((s) => typeof s === 'string' && s.length > 0 && s.length <= 20) : isRecord(pair) && typeof pair.open === 'string' && typeof pair.close === 'string';
      if (!ok) issues.error(at(at(path, key), i), 'must be a [open, close] pair');
    });
  };
  pairList('brackets');
  pairList('autoClosingPairs');
  pairList('surroundingPairs');
  if (isRecord(config.comments)) {
    const { lineComment, blockComment } = config.comments;
    if (lineComment !== undefined && typeof lineComment !== 'string') issues.error(at(path, 'comments.lineComment'), 'must be a string');
    if (blockComment !== undefined && !(Array.isArray(blockComment) && blockComment.length === 2 && blockComment.every((s) => typeof s === 'string'))) issues.error(at(path, 'comments.blockComment'), 'must be [start, end]');
  } else if (config.comments !== undefined) issues.error(at(path, 'comments'), 'must be an object');
  const regexes: [string, unknown][] = [['wordPattern', config.wordPattern]];
  if (isRecord(config.indentationRules)) for (const [k, v] of Object.entries(config.indentationRules)) regexes.push([`indentationRules.${k}`, v]);
  if (isRecord(config.folding) && isRecord(config.folding.markers)) for (const [k, v] of Object.entries(config.folding.markers)) regexes.push([`folding.markers.${k}`, v]);
  for (const [name, value] of regexes) {
    if (value === undefined) continue;
    if (typeof value !== 'string') {
      issues.error(at(path, name), 'must be a regular expression string');
      continue;
    }
    const verdict = checkRegexSource(value);
    if (!verdict.ok) issues.error(at(path, name), `regular expression rejected: ${verdict.reason}`);
  }
}

export function validateSnippetFile(snippets: unknown, path: string, issues: Issues): void {
  if (!isRecord(snippets)) return issues.error(path, 'must be a JSON object');
  const names = Object.keys(snippets);
  if (names.length > 500) return issues.error(path, 'has more than 500 snippets');
  for (const name of names) {
    const s = snippets[name];
    const p = at(path, name);
    if (!isRecord(s)) {
      issues.error(p, 'must be an object');
      continue;
    }
    const text = (v: unknown): boolean => typeof v === 'string' || (Array.isArray(v) && v.every((x) => typeof x === 'string'));
    if (!text(s.prefix) || (typeof s.prefix === 'string' && !s.prefix)) issues.error(at(p, 'prefix'), 'must be a non-empty string or array of strings');
    if (!text(s.body)) issues.error(at(p, 'body'), 'must be a string or array of strings');
    else if ((Array.isArray(s.body) ? s.body.join('\n') : (s.body as string)).length > 20_000) issues.error(at(p, 'body'), 'is too long');
    if (s.description !== undefined && typeof s.description !== 'string') issues.error(at(p, 'description'), 'must be a string');
  }
}
