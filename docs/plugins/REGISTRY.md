# Registry format (schema v1)

Static JSON, no server. Default: `https://raw.githubusercontent.com/adam1442/Kekenik-Code/main/registry/index.json` (setting `plugins.registries`, id `official`; build-time override `KEKENIK_REGISTRY_URL`; extra registries: `plugins.extraRegistries`, one URL or local folder per line).

```jsonc
{ "schema": 1, "generatedAt": "ISO date", "indexes": ["shard2.json"],      // optional shards, resolved relative to this file, ≤ 16
  "plugins": [{
    "id": "publisher.name", "displayName": "≤ 48 chars", "description": "≤ 500",
    "publisher": { "name": "…", "id": "…", "verified": false, "publicKey": "base64 Ed25519 (optional)" },
    "categories": ["Languages"], "keywords": ["…"], "license": "MIT",
    "repository": "https://…", "homepage": "https://…",
    "icon": "data:image/svg+xml;base64,… (≤ 64 KiB) | https://….svg", "readmeUrl": "https://… (fetched lazily, text)",
    "latest": "1.0.1", "preview": false, "deprecated": { "reason": "…", "replacedBy": "other.id" },
    "recommendations": { "fileExtensions": [".abc"], "fileNames": ["Makefile.abc"] },
    "versions": [{ "version": "1.0.1", "engines": { "kekenik": "^0.0.20", "api": 1 }, "kind": "declarative|code",
      "permissions": [], "url": "https://…/x.kplugin", "sha256": "64 hex", "size": 2345,
      "publishedAt": "ISO date", "minAppVersion": "0.0.20", "changelogUrl": "https://…", "signature": "ed25519:<base64>" }] }] }
```
Rules enforced by `src/plugins/catalog/registry.ts` (CI and the app use the same code): unknown fields ignored; a bad plugin/version is skipped with a warning; `https:` only (local registries may use relative paths without `..`); size 1 B – 5 MiB; index ≤ 8 MB; icons are `data:` URIs or `.svg` over https (binary images cannot pass the text-only HTTP service, so PNG icons must be inlined as `data:`).

**Client behaviour** (`catalog/client.ts`): fresh cache (≤ 6 h) → no request; stale → `If-None-Match` (304 keeps the cache); failure → stale cache (“offline” hint) → bundled snapshot (default registry only); exponential back-off 30 s → 1 h; clock set back → cache treated as stale; HTML/oversized/invalid bodies are never cached. The same plugin id in several registries yields several results (registry badge, `<id>@<registry>` key) — never an override. “Verified” is honoured only from the default registry.

**Signatures (reserved slot):** `signature = ed25519:<base64>` over the raw SHA-256 digest, key = `publisher.publicKey`. Verified with WebCrypto where the WebView supports Ed25519; otherwise shown as **unverified** — never as verified.
