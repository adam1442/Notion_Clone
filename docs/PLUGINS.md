# Plugin architecture (v1)

## Scope
The host is additive: existing IDE features remain built-in and are not migrated. Plugins use API version 1, register during bootstrap, and own their resources through a disposable subscription collection.

## Security boundary
**Only trusted, bundled plugin modules are executable in v1.** JavaScript modules execute in the IDE WebView and are not a security sandbox. Do not load third-party JavaScript from a marketplace or arbitrary archive. Plugin context exposes Monaco language-provider registration only; it does not expose raw Tauri commands, filesystem or process services.

Community package installation, signature verification, isolated Worker/iframe execution, capability brokering, marketplace, update and uninstall workflows are intentionally not enabled until a secure external-plugin runtime exists.

## Authoring
Implement `IdePlugin` from `src/plugins/api.ts`, provide a unique reverse-domain manifest ID and API version 1, register every resource with `context.subscriptions.add`, implement optional cleanup, then register the module in `src/plugins/register.ts`.

## Lifecycle
Enabled plugins activate after Monaco is loaded. Disabled IDs are persisted locally. Deactivation disposes registered providers and listeners. Activation failures are isolated and shown in Settings → Plugins.

## Built-in example
See `src/plugins/shaders/glsl.ts` and `src/plugins/shaders/README.md`.
