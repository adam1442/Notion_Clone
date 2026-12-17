/**
 * Every external id / URL / version rule used to provision language servers lives in THIS file.
 * (The Rust side - `src-tauri/src/lsp_install.rs` - mirrors the NuGet ids because it performs the download;
 * keep both in sync. The TypeScript side only needs them for messages, folder detection and runtime checks.)
 *
 * VERIFICATION STATUS (checked against the live feed while writing 09B-2, not on a Windows machine):
 *  - VERIFIED  nuget.org flat container `.../microsoft.codeanalysis.languageserver.win-x64/index.json` exists and lists
 *              version 5.0.0-1.25277.114; the .nupkg (65.7 MB) contains
 *              `content/LanguageServer/win-x64/Microsoft.CodeAnalysis.LanguageServer.dll` and a `net9.0` runtimeconfig.
 *  - NOT VERIFIED (needs a real run, see docs/WINDOWS_TEST_CHECKLIST.md): that the extracted server starts and speaks the
 *              protocol the Roslyn profile expects; that newer package versions keep the same content layout.
 *  - NOT VERIFIED  the nuget.org package hash/signature is not checked (HTTPS + zip CRC only).
 */
export const ROSLYN_PACKAGE_ID = 'Microsoft.CodeAnalysis.LanguageServer.win-x64';
export const ROSLYN_FEED_INDEX = 'https://api.nuget.org/v3-flatcontainer/microsoft.codeanalysis.languageserver.win-x64/index.json';
/** Entry point inside the extracted package (`content/LanguageServer/win-x64/`). */
export const ROSLYN_DLL = 'Microsoft.CodeAnalysis.LanguageServer.dll';
/** The packaged server targets net9.0 (see the runtimeconfig in the package): any Microsoft.NETCore.App >= this major satisfies it. */
export const ROSLYN_MIN_RUNTIME_MAJOR = 9;
/** Sub-folders searched (in this order) when the user selects a folder manually. */
export const ROSLYN_DLL_SEARCH_DIRS: readonly string[] = ['', 'content/LanguageServer/win-x64', 'LanguageServer/win-x64', 'win-x64', 'lib/net9.0'];

export const CSHARP_LS_PACKAGE_ID = 'csharp-ls';
export const CSHARP_LS_EXE = 'csharp-ls.exe';

/** Microsoft's official download page (shown when no SDK is installed). */
export const DOTNET_DOWNLOAD_URL = 'https://dotnet.microsoft.com/download';
