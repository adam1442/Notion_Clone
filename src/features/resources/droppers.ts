export type Dropper = () => number | void | Promise<number | void>;

/**
 * Cache droppers for features that are loaded lazily: each imports its module on demand, so Free Memory never
 * pulls a feature chunk into memory just to clear an empty cache. Return value = rough bytes released.
 */
export const BUILT_IN_DROPPERS: Record<string, Dropper> = {
  'git blame': async () => (await import('@/features/git/editor/blame')).clearBlameCache(),
  'git HEAD blobs': async () => (await import('@/features/git/editor/editorUtil')).clearHeadTextCache(),
  'search preview': async () => (await import('@/features/search/PreviewPane')).clearPreviewCache(),
  'local type index': async () => {
    const { typeIndex } = await import('@/features/search/providers/typeIndex');
    const before = typeIndex.all().length;
    typeIndex.clear();
    return before * 120;
  },
  nuget: async () => (await import('@/features/nuget/nugetApi')).clearNuGetCache(),
  'XAML lens files': async () => (await import('@/features/codelens/wpfContributors')).clearWpfLensCache(),
  'CodeLens results': async () => (await import('@/features/codelens/provider')).clearCodeLensCache() * 300,
};
