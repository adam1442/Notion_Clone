export interface PluginSnippet {
  prefix: string;
  body: string;
  description: string;
}

export interface PluginLanguageContribution {
  id: string;
  name: string;
  extensions: string[];
  aliases: string[];
  keywords: string[];
  types: string[];
  constants: string[];
  snippets: PluginSnippet[];
}

export interface KPluginPackage {
  format: 'kekenik-plugin';
  formatVersion: 1;
  manifest: {
    id: string;
    name: string;
    version: string;
    publisher: string;
    description: string;
    icon?: 'puzzle' | 'code-2';
    readme?: string;
  };
  contributes: {
    languages: PluginLanguageContribution[];
  };
}

const MAX_PACKAGE_BYTES = 256 * 1024;
const MAX_README_CHARS = 32 * 1024;
const ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const LANGUAGE_ID = /^[a-z][a-z0-9-]{1,31}$/;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const RESERVED_EXTENSIONS = new Set([
  '.cs','.csx','.cake','.razor','.cshtml','.vbhtml','.xml','.xaml','.axaml','.resx','.xsd','.xsl','.xslt','.svg','.nuspec','.ruleset','.manifest','.plist','.user','.config','.csproj','.fsproj','.vbproj',
  '.props','.targets','.projitems','.sln','.slnx','.json','.jsonc','.json5','.webmanifest','.md','.markdown','.yml',
  '.yaml','.ini','.cfg','.conf','.properties','.editorconfig','.gitignore','.gitattributes','.dockerignore',
  '.ps1','.psm1','.psd1','.bat','.cmd','.sh','.bash','.zsh','.sql','.html','.htm','.css','.js','.mjs','.cjs',
  '.jsx','.ts','.tsx','.mts','.glsl','.vert','.frag','.com','.geo','.geom','.tesc','.tese','.comp','.txt',
]);

function object(value: unknown, label: string, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  const result = value as Record<string, unknown>;
  for (const key of Object.keys(result)) {
    if (!allowed.includes(key)) throw new Error(`${label} contains unsupported field "${key}".`);
  }
  return result;
}

function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) {
    throw new Error(`${label} must be non-empty and no longer than ${max} characters.`);
  }
  return value.trim();
}

function words(value: unknown, label: string, maxItems = 256): string[] {
  if (!Array.isArray(value) || value.length > maxItems) throw new Error(`${label} must be an array with at most ${maxItems} entries.`);
  const result = value.map((entry, index) => {
    const item = text(entry, `${label}[${index}]`, 64);
    if (!IDENTIFIER.test(item)) throw new Error(`${label}[${index}] is not a valid identifier.`);
    return item;
  });
  if (new Set(result).size !== result.length) throw new Error(`${label} contains duplicate entries.`);
  return result;
}


function labels(value: unknown, label: string, maxItems = 16): string[] {
  if (!Array.isArray(value) || value.length > maxItems) throw new Error(`${label} must be an array with at most ${maxItems} entries.`);
  const result = value.map((entry, index) => text(entry, `${label}[${index}]`, 64));
  if (new Set(result).size !== result.length) throw new Error(`${label} contains duplicate entries.`);
  return result;
}

export function parseKPlugin(source: string): KPluginPackage {
  if (new TextEncoder().encode(source).byteLength > MAX_PACKAGE_BYTES) throw new Error('Package is too large (maximum 256 KiB).');
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { throw new Error('The .kplugin file is not valid JSON.'); }

  const root = object(parsed, 'Package', ['format','formatVersion','manifest','contributes']);
  if (root.format !== 'kekenik-plugin' || root.formatVersion !== 1) throw new Error('Unsupported .kplugin format or version.');

  const manifest = object(root.manifest, 'manifest', ['id','name','version','publisher','description','icon','readme']);
  const id = text(manifest.id, 'manifest.id', 128);
  if (!ID.test(id) || !id.includes('.')) throw new Error('manifest.id must be a reverse-domain style id, for example com.example.my-plugin.');
  const version = text(manifest.version, 'manifest.version', 64);
  if (!VERSION.test(version)) throw new Error('manifest.version must use semantic versioning (for example 1.0.0).');
  const icon = manifest.icon === undefined ? 'puzzle' : manifest.icon;
  if (icon !== 'puzzle' && icon !== 'code-2') throw new Error('manifest.icon must be "puzzle" or "code-2".');
  let readme = '';
  if (manifest.readme !== undefined) {
    if (typeof manifest.readme !== 'string' || manifest.readme.length > MAX_README_CHARS) {
      throw new Error(`manifest.readme must be a string no longer than ${MAX_README_CHARS} characters.`);
    }
    readme = manifest.readme;
  }

  const contributes = object(root.contributes, 'contributes', ['languages']);
  if (!Array.isArray(contributes.languages) || contributes.languages.length < 1 || contributes.languages.length > 8) {
    throw new Error('contributes.languages must contain between 1 and 8 language definitions.');
  }

  const seenLanguageIds = new Set<string>();
  const seenExtensions = new Set<string>();
  const languages = contributes.languages.map((raw, index): PluginLanguageContribution => {
    const item = object(raw, `contributes.languages[${index}]`, ['id','name','extensions','aliases','keywords','types','constants','snippets']);
    const languageId = text(item.id, `languages[${index}].id`, 32);
    if (!LANGUAGE_ID.test(languageId) || seenLanguageIds.has(languageId)) throw new Error(`Invalid or duplicate language id: ${languageId}`);
    seenLanguageIds.add(languageId);
    if (!Array.isArray(item.extensions) || item.extensions.length < 1 || item.extensions.length > 16) {
      throw new Error(`languages[${index}].extensions must contain 1–16 extensions.`);
    }
    const extensions = item.extensions.map((rawExtension, extensionIndex) => {
      const extension = text(rawExtension, `languages[${index}].extensions[${extensionIndex}]`, 16).toLowerCase();
      if (!/^\.[a-z0-9][a-z0-9_-]*$/.test(extension) || RESERVED_EXTENSIONS.has(extension) || seenExtensions.has(extension)) {
        throw new Error(`Unsupported, reserved or duplicate file extension: ${extension}`);
      }
      seenExtensions.add(extension);
      return extension;
    });
    const aliases = item.aliases === undefined ? [] : labels(item.aliases, `languages[${index}].aliases`, 16);
    const keywords = words(item.keywords ?? [], `languages[${index}].keywords`);
    const types = words(item.types ?? [], `languages[${index}].types`);
    const constants = words(item.constants ?? [], `languages[${index}].constants`);
    const snippetsRaw = item.snippets ?? [];
    if (!Array.isArray(snippetsRaw) || snippetsRaw.length > 64) throw new Error('Each language may define at most 64 snippets.');
    const prefixes = new Set<string>();
    const snippets = snippetsRaw.map((rawSnippet, snippetIndex) => {
      const snippet = object(rawSnippet, `snippets[${snippetIndex}]`, ['prefix','body','description']);
      const prefix = text(snippet.prefix, 'snippet.prefix', 64);
      if (prefixes.has(prefix)) throw new Error(`Duplicate snippet prefix: ${prefix}`);
      prefixes.add(prefix);
      return {
        prefix,
        body: (() => {
          if (typeof snippet.body !== 'string' || snippet.body.length === 0 || snippet.body.length > 2048) throw new Error('snippet.body must be non-empty and no longer than 2048 characters.');
          return snippet.body;
        })(),
        description: snippet.description === undefined ? '' : text(snippet.description, 'snippet.description', 160),
      };
    });
    return {
      id: languageId,
      name: text(item.name, `languages[${index}].name`, 64),
      extensions,
      aliases,
      keywords,
      types,
      constants,
      snippets,
    };
  });

  return {
    format: 'kekenik-plugin',
    formatVersion: 1,
    manifest: {
      id,
      name: text(manifest.name, 'manifest.name', 80),
      version,
      publisher: text(manifest.publisher, 'manifest.publisher', 80),
      description: text(manifest.description, 'manifest.description', 240),
      icon,
      readme,
    },
    contributes: { languages },
  };
}

export function serializeKPlugin(pkg: KPluginPackage): string {
  return JSON.stringify(pkg, null, 2);
}
