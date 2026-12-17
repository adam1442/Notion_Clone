import { platform } from '@/app/services';
import { join } from '@/platform/path';
import type { Catalog } from './catalog/catalog';
import { validateCatalogFile } from './catalog/index';

export interface CatalogLoadResult {
  loaded: string[];
  errors: string[];
}

const MAX_FILES = 50;
const MAX_BYTES = 2 * 1024 * 1024;

async function readJson(path: string): Promise<unknown> {
  const bytes = await platform().fs.readBytes(path);
  if (bytes.byteLength > MAX_BYTES) throw new Error('file is larger than 2 MB');
  return JSON.parse(new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, ''));
}

async function collect(path: string, out: string[]): Promise<void> {
  const st = await platform().fs.stat(path).catch(() => null);
  if (!st) return;
  if (st.kind === 'file') {
    if (path.toLowerCase().endsWith('.json')) out.push(path);
    return;
  }
  const entries = await platform().fs.readDir(path).catch(() => []);
  for (const e of entries) if (e.kind === 'file' && e.name.toLowerCase().endsWith('.json')) out.push(e.path);
}

/**
 * Loads third-party catalogs (same schema as the built-in data, see docs/XAML_CATALOG.md) from
 * `<workspace>/.kekenik/xaml-catalog/*.json` and from the `xaml.catalog.extraPaths` setting. Never throws.
 */
export async function loadExtraCatalogs(catalog: Catalog, root: string | undefined, extraPaths: string[]): Promise<CatalogLoadResult> {
  const files: string[] = [];
  if (root) await collect(join(root, '.kekenik', 'xaml-catalog'), files);
  for (const p of extraPaths) await collect(root && !/^([A-Za-z]:|\/)/.test(p) ? join(root, p) : p, files);
  const result: CatalogLoadResult = { loaded: [], errors: [] };
  for (const f of Array.from(new Set(files)).slice(0, MAX_FILES)) {
    try {
      const v = validateCatalogFile(await readJson(f), f);
      if (typeof v === 'string') result.errors.push(v);
      else {
        catalog.add(v);
        result.loaded.push(f);
      }
    } catch (e) {
      result.errors.push(`${f}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return result;
}
