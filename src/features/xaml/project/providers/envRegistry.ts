import type { Catalog } from '../../catalog/catalog';
import type { XamlDocument } from '../../parser/types';
import type { ProjEnv } from '../core/project';
import { projectCatalog } from '../core/projectCatalog';

/** The runtime (or a self-check) tells the providers which project a parsed document belongs to. */
export type EnvResolver = (doc: XamlDocument, catalog: Catalog) => ProjEnv | undefined;

let resolver: EnvResolver | null = null;

export function setEnvResolver(r: EnvResolver | null): void {
  resolver = r;
}

export function envFor(doc: XamlDocument, catalog: Catalog): ProjEnv | undefined {
  const env = resolver?.(doc, catalog);
  // every project-aware provider sees the project's own types through its overlay catalog
  return env && { ...env, cat: projectCatalog(env.p, env.cat) };
}

export const lineOf = (text: string, offset: number): number => {
  let n = 1;
  for (let i = text.indexOf('\n'); i >= 0 && i < offset; i = text.indexOf('\n', i + 1)) n++;
  return n;
};
