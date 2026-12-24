import { MAX_ICON_BYTES, pngProblem, svgProblems } from './images';
import { validateLanguageConfiguration, validateMonarchGrammar, validateSnippetFile } from './contributes';
import type { PluginManifest } from './manifestTypes';
import { Issues } from './validation';

export const MAX_README_BYTES = 256 * 1024;
export const MAX_MAIN_BYTES = 2 * 1024 * 1024;

const decoder = new TextDecoder('utf-8', { fatal: true });

/** Decodes UTF-8 (BOM tolerated); returns null when the bytes are not valid UTF-8. */
export function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    const text = decoder.decode(bytes);
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  } catch {
    return null;
  }
}

export function parseJsonFile(bytes: Uint8Array, path: string, issues: Issues): unknown {
  const text = decodeUtf8(bytes);
  if (text === null) {
    issues.error(path, 'is not valid UTF-8');
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    issues.error(path, `is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

/**
 * Checks that every file the manifest refers to exists and is acceptable (icon, readme, main, grammars, snippets…).
 * Works on an in-memory file map so it serves `.kplugin` archives and unpacked developer folders alike.
 */
export function validateContents(manifest: PluginManifest, files: ReadonlyMap<string, Uint8Array>, issues: Issues): void {
  const icon = files.get(manifest.icon);
  if (!icon) issues.error('icon', `file "${manifest.icon}" is missing from the package`);
  else if (icon.length > MAX_ICON_BYTES) issues.error('icon', `is larger than ${MAX_ICON_BYTES / 1024} KiB`);
  else if (/\.png$/i.test(manifest.icon)) {
    const problem = pngProblem(icon);
    if (problem) issues.error('icon', problem);
  } else {
    const text = decodeUtf8(icon);
    if (text === null) issues.error('icon', 'SVG is not valid UTF-8');
    else for (const p of svgProblems(text)) issues.error('icon', p);
  }

  const readme = files.get(manifest.readme);
  if (!readme) issues.error('readme', `file "${manifest.readme}" is missing from the package`);
  else if (readme.length > MAX_README_BYTES) issues.error('readme', `is larger than ${MAX_README_BYTES / 1024} KiB`);
  else if (decodeUtf8(readme) === null) issues.error('readme', 'is not valid UTF-8');

  if (manifest.changelog && !files.has(manifest.changelog)) issues.warn('changelog', `file "${manifest.changelog}" is missing from the package`);

  if (manifest.main) {
    const main = files.get(manifest.main);
    if (!main) issues.error('main', `file "${manifest.main}" is missing from the package`);
    else if (main.length > MAX_MAIN_BYTES) issues.error('main', `is larger than ${MAX_MAIN_BYTES / 1024 / 1024} MiB`);
    else if (decodeUtf8(main) === null) issues.error('main', 'is not valid UTF-8');
  }

  const c = manifest.contributes;
  const each = (entries: { path: string }[] | undefined, name: string, check: (data: unknown, path: string) => void): void => {
    (entries ?? []).forEach((entry, i) => {
      const where = `contributes.${name}[${i}].path`;
      const bytes = files.get(entry.path);
      if (!bytes) return issues.error(where, `file "${entry.path}" is missing from the package`);
      if (bytes.length > 1024 * 1024) return issues.error(where, 'is larger than 1 MiB');
      const data = parseJsonFile(bytes, `${entry.path}`, issues);
      if (data !== undefined) check(data, entry.path);
    });
  };
  each(c.grammars, 'grammars', (data, path) => validateMonarchGrammar(data, path, issues));
  each(c.languageConfigurations, 'languageConfigurations', (data, path) => validateLanguageConfiguration(data, path, issues));
  each(c.snippets, 'snippets', (data, path) => validateSnippetFile(data, path, issues));
}
