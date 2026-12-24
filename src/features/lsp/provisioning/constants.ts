/**
 * Every external id / URL / version rule used to provision language servers lives in THIS file.
 * (The Rust side - `src-tauri/src/lsp_install.rs` - mirrors the NuGet ids because it performs the download;
 * keep both in sync. The TypeScript side only needs them for messages, folder detection and runtime checks.)
 *
 * The server is Microsoft's `roslyn-language-server.win-x64` package (files under `tools/net<N>.0/win-x64/`).
 * The older `Microsoft.CodeAnalysis.LanguageServer.win-x64` package stopped at 5.0 and cannot analyse C# 14/15.
 * NOT VERIFIED: the nuget.org package hash/signature is not checked (HTTPS + zip CRC only).
 */
export const ROSLYN_PACKAGE_ID = 'roslyn-language-server.win-x64';
export const ROSLYN_FEED_INDEX = 'https://api.nuget.org/v3-flatcontainer/roslyn-language-server.win-x64/index.json';
/** Entry point inside the extracted package (`tools/net10.0/win-x64/`). */
export const ROSLYN_DLL = 'Microsoft.CodeAnalysis.LanguageServer.dll';
/** The packaged server targets net10.0 (see the runtimeconfig in the package): any Microsoft.NETCore.App >= this major satisfies it. */
export const ROSLYN_MIN_RUNTIME_MAJOR = 10;
/** Sub-folders searched (in this order) when the user selects a folder manually. */
export const ROSLYN_DLL_SEARCH_DIRS: readonly string[] = ['', 'tools/net10.0/win-x64', 'win-x64'];

export const CSHARP_LS_PACKAGE_ID = 'csharp-ls';
export const CSHARP_LS_EXE = 'csharp-ls.exe';

/** Microsoft's official download page (shown when no SDK is installed). */
export const DOTNET_DOWNLOAD_URL = 'https://dotnet.microsoft.com/download';
