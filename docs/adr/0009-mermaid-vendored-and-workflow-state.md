# ADR-0009: Mermaid ships as a vendored static asset; tab state lives in localStorage

Status: accepted (phase 6B). Supersedes nothing; refines ADR-0002 (single-file build) and ADR-0008's localStorage rule.

## Context

1. The diagram block needs Mermaid. `import('mermaid')` pulls in thousands of modules. With the default single-file build (ADR-0002, `vite-plugin-singlefile` inlines every dynamic import) the production build exhausted memory and was killed; even if it had succeeded it would have grown `dist/index.html` by several MB and the multi-file build would carry ~3 MB of chunks.
2. Tabs must be known synchronously before the first route renders, are per device, and should not be exported.

## Decision

1. Mermaid is **not bundled**. Its self-contained browser build is copied to `public/vendor/mermaid.min.js` (3.5 MB, precached by the service worker, so diagrams work offline) and injected with a `<script>` on first use. The npm package remains a dependency for its TypeScript types and as the source of that file (refresh with `cp node_modules/mermaid/dist/mermaid.min.js public/vendor/`). A deployment that serves *only* `index.html` (the literal reading of ADR-0002) will show the diagram's source plus a load error instead of the picture; everything else is unaffected. KaTeX is small enough to stay a normal lazy chunk (math is rendered as MathML, so no font files).
2. Tab state is kept in `localStorage` (`daftar.tabs`) exactly like feature flags and glass preferences, not in IndexedDB or `Prefs`.

## Consequences

- No Mermaid code in the initial bundle or in the build graph; build time and memory return to normal.
- A new static asset must be refreshed by hand when Mermaid is upgraded (documented in HANDOFF.md).
- Tabs are not part of exports and do not roam between devices (intended).
