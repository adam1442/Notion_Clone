import { create } from 'zustand';

/**
 * Catalog abstraction. The Plugin Manager knows nothing about networks: a source (the marketplace client, agent 05) registers
 * itself here, and the Marketplace / Updates tabs appear. With no source the tabs do not exist.
 */
export interface CatalogQuery {
  text: string;
  category?: string;
  sort: 'relevance' | 'name' | 'updated';
  /** Opaque cursor returned by the previous page. */
  cursor?: string;
  pageSize: number;
}

export interface CatalogEntry {
  id: string;
  name: string;
  publisher: string;
  version: string;
  description: string;
  iconUrl?: string;
  categories: string[];
  verified?: boolean;
  downloads?: number;
  updatedAt?: number;
}

export interface CatalogPage {
  entries: CatalogEntry[];
  nextCursor?: string;
  total?: number;
  /** Categories with counts for the sidebar (first page). */
  categories?: { name: string; count: number }[];
}

export interface CatalogDetails extends CatalogEntry {
  readme?: string;
  changelog?: string;
  versions: string[];
  repository?: string;
}

export interface UpdateInfo {
  id: string;
  installedVersion: string;
  latestVersion: string;
}

export interface Progress {
  /** 0..1, `undefined` when unknown. */
  fraction?: number;
  message?: string;
}

export interface InstallResult {
  id: string;
  version: string;
}

export interface PluginCatalogSource {
  id: string;
  title: string;
  search(q: CatalogQuery, signal: AbortSignal): Promise<CatalogPage>;
  details(id: string): Promise<CatalogDetails>;
  installedUpdates?(): Promise<UpdateInfo[]>;
  install(id: string, version: string, progress: (p: Progress) => void, signal: AbortSignal): Promise<InstallResult>;
}

export interface Disposable {
  dispose(): void;
}

interface CatalogState {
  sources: readonly PluginCatalogSource[];
}

export const useCatalogSources = create<CatalogState>(() => ({ sources: [] }));

export function registerCatalogSource(source: PluginCatalogSource): Disposable {
  useCatalogSources.setState((s) => ({ sources: [...s.sources.filter((x) => x.id !== source.id), source] }));
  return {
    dispose: () => useCatalogSources.setState((s) => ({ sources: s.sources.filter((x) => x !== source) })),
  };
}

export const listCatalogSources = (): readonly PluginCatalogSource[] => useCatalogSources.getState().sources;
export const hasCatalogSource = (s: CatalogState): boolean => s.sources.length > 0;
