# Security notes

- **No backend, no network**: everything is local. `connect-src 'self'`; there is no telemetry. Diagnostics export is a local file.
- **CSP** (meta tag in `index.html`): `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`.
  `'unsafe-inline'` is needed because the default build is a single inlined file (ADR-0002) and the pre-paint bootstrap is inline. No `eval`/`new Function` anywhere. `worker-src blob:` serves the inlined search worker.
  For a host that serves the multi-file build (`DAFTAR_MULTI_FILE=1`): send the same policy as an HTTP header, hash the bootstrap script (`script-src 'self' 'sha256-<hash of the inline script>'`), keep `style-src 'unsafe-inline'` (Radix/floating-ui set inline positioning styles), and add `frame-ancestors 'none'` (cannot be set from a meta tag).
- **Pasted HTML** goes through DOMPurify (`transformPastedHTML`, `features/io/sanitizeHtml.ts`) before ProseMirror parses it.
- **Imported content** (`core/io/sanitize.ts`): link targets only http/https/mailto/tel; image `src` only http/https or an imported asset; bookmark URLs http/https; nesting depth capped at 64; raw HTML in Markdown is reduced to text (DOMPurify in the UI, regex fallback in core). SVG images are rejected (can carry script); only png/jpeg/gif/webp/avif assets are accepted.
- **Archives**: zip imports are limited to 512 MB expanded / 128 MB per file (zip-bomb guard).
- **Dependencies**: `npm audit --omit=dev` reports 0 vulnerabilities at the end of phase 5 (CI runs it at `--audit-level=high`).
