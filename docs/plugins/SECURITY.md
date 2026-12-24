# Plugin security model

**Be honest about what a Worker is.** A Web Worker is a *good isolation layer, not a perfect security boundary* against a determined attacker (CPU exhaustion, memory growth, side channels, engine bugs). The design layers several mitigations and relies on review for the rest.

## Tiers and trust
* **A (built-in)** is first-party code: full API. **B (declarative)** is data only; the worst case is a rejected/odd contribution. **C (code)** is untrusted: off by default.
* Installing Tier C requires **both** the setting `plugins.allowCodePlugins` **and** a persisted user consent for *every* requested permission (`PluginState.consent`). The Agent 03/05 UI must show the list; the host enforces it (`install()` → `code-plugins-disabled` / `consent-required`; `blockReason()` re-checks on every start, so turning the setting off blocks and deactivates running plugins).

## Layers for Tier C
1. **No host APIs by default.** The worker only sees the RPC context; every call goes through `host/context.ts` which checks the permission *declared ∧ consented* and namespaces commands (`<pluginId>.*`; foreign commands can neither be registered nor executed).
2. **CSP.** A blob worker inherits the creator's CSP: `connect-src 'self' ipc: http://ipc.localhost` blocks `fetch`/XHR/WebSocket to any other host; `script-src 'self'` forbids `eval`/`new Function` (we never use them — the plugin source is *concatenated* after the prelude as ordinary script text). `importScripts()` of remote URLs is blocked by `script-src`; the prelude additionally replaces `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `importScripts`, `Worker`, `SharedWorker`, `BroadcastChannel`, `indexedDB`, `caches`, `WebTransport` and the raw `postMessage` with throwing stubs on the whole prototype chain (verified by tests that execute the real prelude in `node:vm`). *Not verified in a browser from this sandbox:* the exact CSP behaviour of blob workers in WebView2 — first Windows test must confirm `fetch('https://example.com')` fails inside a plugin.
3. **Protocol hardening.** Every worker→host message is validated; sizes are capped (1 MiB RPC result, 2 MiB document text, ≤ 20 status items / diagnostic collections, ≤ 5000 diagnostics, 5 MiB storage); `workspace.readFile` needs `workspace.read`, a trusted workspace (Workspace Trust) and a path under the root.
4. **Timeouts and watchdog.** Completion/hover 400 ms, everything else 1.5 s, activation 10 s, deactivation 3–5 s. A late answer is dropped; stale answers (document version changed) are dropped. 3 consecutive timeouts ⇒ the worker is terminated (`terminate()`), the plugin goes to `error` and a failure is booked. Wall-clock only: the host cannot measure a worker's CPU or memory — a plugin can burn a core until its next timeout. Error budget: 3 failures / 10 min ⇒ auto-disable.
5. **Registry review** (Agent 05) is the real defence for published plugins.

## Regex data (Tier B grammars)
Static rejection of the classic catastrophic shapes + a size limit + a short execution budget. A regex engine that backtracks **cannot be interrupted**; the execution budget only catches patterns that slip through the static check *on small inputs* (a pattern that hangs would hang the validator). The static rule is conservative (it rejects some harmless patterns) but it is a heuristic, not a proof. Grammars are tokenised by Monaco's Monarch on the UI thread, so Agent 10 should add a worst-case line-length test.

## Known gaps
* No CPU/memory quota for workers (see above). No per-plugin network permission yet (`network.registry` is reserved). `platform().http` still has no host allow-list (AUDIT B06) — plugins never get it.
* Tier A plugins are trusted; `ctx.monaco` gives them the whole editor.
* SVG icons are validated by a strict string-based check, never "cleaned"; they must still be rendered through `<img>` (not inline) by the UI.

## Marketplace threat model (Agent 05)

| Threat | Mitigation |
|---|---|
| Malicious / hijacked registry file | Entries are untrusted input (defensive parser, https-only URLs, caps). A registry can only *point* at packages; it cannot make the app run anything without the install dialog and, for code plugins, the global switch + explicit permission consent. “Verified” labels are honoured only from the built-in registry. |
| Tampered or swapped package | SHA-256 from the registry must equal the downloaded bytes (constant-time compare) **before** the package is opened; size cap = announced size + 1 KiB (≤ 5 MiB). Staged files live only in `<data>/cache/updates` and are always deleted. |
| Registry says “harmless”, package asks for more | After unpacking, `id`, `version`, `kind`, `permissions`, `engines` must equal the registry entry — more permissions ⇒ rejected. Updates that add permissions require a new consent (never silent). |
| Zip-slip / zip bombs / symlinks | The hardened `.kplugin` reader (Agent 02) runs on every package, from every source. |
| MITM / downgrade | https only (Rust enforces it again); redirects ≤ 5. |
| Partial installs | `state.json` commit point + staging; fault-injection tests at every stage and a simulated full disk. A failed update rolls back to the previous version. |
| Tracking | No telemetry, cookies or identifiers. Requests: the index (user-triggered or cached ≥ 6 h), READMEs/icons of the plugin you open, packages you install, and ONE optional update check ≥ 30 s after start (≤ once/24 h, switch `plugins.autoCheckUpdates`). Recommendations use only the cached/bundled list. |
| Supply-chain via CI (registry workflow) | It downloads and *reads* assets with the hardened reader; it never executes plugin code. |

Residual risks: no HTTP host allow-list for plugin-originated traffic (plugins have no network API); signatures are an unused slot until a publisher key infrastructure exists; the registry is only as trustworthy as its maintainers' review (see PUBLISHING.md checklist). What “verified” means: a maintainer confirmed that the publisher controls the linked repository.

## Shader tools (Agent 09)
The GLSL plugin downloads executables only on request, from HTTPS URLs with SHA-256 pinned in
`builtin/glsl/toolchain/tools-manifest.json`, and re-hashes them before use. Executable paths come from application
settings only. All processes go through the Workspace Trust guard with argument arrays. Workspace preview state is
sanitised; preview shaders never fetch remote data. Details: `glsl/TOOLCHAIN.md`, `glsl/PREVIEW.md`.
