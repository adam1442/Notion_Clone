/**
 * Server-specific strings for source-generated documents live HERE (the “profile” part), not in the viewer code.
 *
 * Roslyn (Microsoft.CodeAnalysis.LanguageServer, as used by the C# extension) reports generator output as
 * `roslyn-source-generated://…` URIs and serves the text through the custom request `sourceGeneratedDocument/_roslyn_getText`
 * (params `{ textDocument: { uri } }`, result `{ text }`). ⏭ ASSUMED from the public server source / C# extension, NOT verified
 * on a real server by this project (no Windows / server available while writing). If the request fails the location is dropped and
 * the on-disk files (obj/**) remain available through Explorer ▸ Generated.
 */
export const SOURCE_GENERATED_SCHEME = /^roslyn-source-generated:/i;

export const SOURCE_GENERATED_REQUESTS: { method: string; params: (uri: string) => unknown; pick: (res: unknown) => string | null }[] = [
  {
    method: 'sourceGeneratedDocument/_roslyn_getText',
    params: (uri) => ({ textDocument: { uri } }),
    pick: (r) => (typeof (r as { text?: unknown } | null)?.text === 'string' ? (r as { text: string }).text : null),
  },
];
