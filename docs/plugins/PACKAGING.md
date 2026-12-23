# `.kplugin` packages

A `.kplugin` is a ZIP: `plugin.json`, icon, `README.md`, optional `CHANGELOG.md`, `LICENSE*`, `assets/**`, `dist/**` (Tier C code), `grammars/**`, `snippets/**`.

`readKPlugin(bytes, limits)` → `{ manifest, files: Map, sha256, warnings }` or throws `PackageError` (list of `{path, message}`).
Limits (default): 5 MiB compressed, 20 MiB uncompressed, 500 entries, 8 MiB per file, ratio guard (> 200× for files > 1 MiB).
Rejected: absolute paths, drive letters, `..`/`.`/empty segments, backslashes, NUL, Windows-invalid characters and reserved names (`CON`, `NUL`, `COM1`…), trailing dots/spaces, names differing only by case, duplicates, symlinks, encryption, ZIP64, unknown compression methods, lying size/CRC (every inflated file is checked against the central directory), non-UTF-8 manifest (BOM tolerated), missing icon/readme/main/referenced files, unsafe SVG, bad PNG, bad grammar/snippet/configuration files.
`writeKPlugin(files)` is deterministic (sorted entries, fixed 1980 timestamps) — used by the SDK and tests. Uses `fflate`.

## On disk (`<appData>/plugins/`, portable: `<exe>/data/plugins/`)
```
installed/<id>/<version>/…   immutable, ≤ 2 versions kept (current + previous)
state.json                   enabled, versions, source, pinned, consent, failures — written atomically; THE commit point
data/<id>/store.json         plugin-private storage (JSON, 5 MiB quota)
cache/  staging/             staging is purged on startup
SAFE_MODE                    marker file → safe mode
```
Install = unpack to `staging/` → `rename` into `installed/` → write `state.json`. Anything `state.json` does not reference is garbage and is removed by `PluginRepository.init()` (interrupted install/uninstall); a referenced-but-missing version rolls back or drops the entry; a corrupt `state.json` is moved to `state.json.bad`. All covered by tests that simulate crashes on `MemoryFs`.
