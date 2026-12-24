# GLSL editor integration (Agent 08)

Plugin `kekenik.glsl-shader-tools`, folder `src/plugins/builtin/glsl/`.

```
index.ts → app/activate.ts            application wiring (settings, status widget, commands, watcher)
             app/appHost.ts           GlslHost on top of the app services
             editor/integration.ts    grammar + configuration + controller + providers   (no app services)
             editor/controller.ts     model tracking, diagnostics, targets, programs
             editor/providers.ts      Monaco providers
             editor/client.ts         worker protocol: lazy start, cancel, stale, crash backoff, 60 s idle stop
             editor/server.ts         runs in the worker; engine → Monaco-shaped data
             editor/glsl.worker.ts
```

## Rules

* The main thread never imports the engine except `engine/stage.ts` and `engine/targets.ts`
  (`__tests__/editor/bundle.test.ts`). Positions are converted in the worker.
* Everything is disposable through `ctx.subscriptions`. Providers are registered directly on Monaco, not through
  `ctx.languages.*`: the public plugin API has no links, code lenses, declarations, on-type formatting or editor openers.
* Protocol messages carry `v: 1` (`editor/protocol.ts`). Requests carry the model version; outdated answers are `null`.
* `#include`: the engine's resolver is synchronous, so the worker records misses, the main thread reads the files
  (`editor/includes.ts`, Workspace Trust rules) and the worker analyses again.
* Target precedence: `editor/targets.ts`.
* Semantic types `glsl*` and `macro` are appended to the shared legend; `lang-glsl` is the last modifier.
* Diagnostics go through `markerPipeline` (owner `glsl`); the Problems window gets them through `setExtraProblems`.

## Testing

`npx vitest run src/plugins/builtin/glsl/__tests__/editor tests/glslPlugin.leak.test.ts`

`__tests__/editor/monaco.test.ts` runs real Monaco under jsdom with the real server behind an in-process transport
(`harness.ts`). It does not cover the real `Worker`, `app/*` UI, rendering or themes on screen.
