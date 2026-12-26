KEKENIK CODE - PORTABLE EDITION (Windows 10 x64)
================================================

RUNNING
-------
1. Unzip the archive anywhere (a USB stick, D:\Tools, your desktop ...).
2. Double-click KekenikCode.exe. There is no installer and nothing is written to the registry.
3. Command line:  KekenikCode.exe [folder | solution (.sln/.slnx) | project (.csproj) | file]
   Starting it again while it is running does NOT open a second window: the path is handed to the
   running instance, which comes to the front and opens it.

DATA DIRECTORY
--------------
Everything the app stores lives in the "data" folder next to KekenikCode.exe:

  data\settings\   settings, key bindings, layout, sessions, window position  (JSON files)
  data\webview\    browser engine profile (cache, local storage)
  data\tools\      downloaded language servers (roslyn-ls, csharp-ls)
  data\logs\       kekenik.log (max 5 files x 2 MB, rotated automatically)
  data\cache\      disposable caches

If the folder cannot be written (for example the program sits in "C:\Program Files" or on a
read-only drive) Kekenik Code automatically falls back to  %APPDATA%\KekenikCode\  and shows
"not portable" in its system information. Moving the whole folder to another PC moves your
settings with it.

PROFILER
--------
Tools > Profiler uses the component in  tools\profiler-host  and needs the .NET 8 runtime or newer.

REQUIREMENTS: MICROSOFT EDGE WEBVIEW2
-------------------------------------
The user interface is rendered by the Microsoft Edge WebView2 Runtime. It is already installed on
Windows 11 and on up-to-date Windows 10 (it ships with Microsoft Edge / Microsoft 365).
If it is missing, Kekenik Code shows a message with the download link and exits:
  https://go.microsoft.com/fwlink/p/?LinkId=2124703   (Evergreen bootstrapper, ~2 MB)

Fully offline / locked-down computers: download the "Fixed Version" x64 runtime (a .cab file) from
  https://developer.microsoft.com/microsoft-edge/webview2/
extract it, and place its folder (the one that contains msedgewebview2.exe) at
  data\webview2-runtime\
Kekenik Code uses it instead of the installed runtime (nothing else to configure).

PLUGINS
-------
Settings > Plugins lists built-in and installed plugins; you can enable, disable, install and remove them there.

  data\plugins\   installed packages, their data and state.json (all portable with the folder)

Safe mode (only core built-ins run): create an empty file  data\plugins\SAFE_MODE  and restart; delete it to leave.
Full plugin reset: close the app and delete the "data\plugins" folder.
Downloaded shader tools live in data\tools\.

RESETTING SETTINGS
------------------
Close the app, then delete the "data\settings" folder (everything) or single files inside it
(for example settings.json, layout.json). To also clear the embedded browser profile delete
"data\webview". The folders are recreated on the next start. If a settings file is ever
corrupted it is renamed to *.corrupt-* and defaults are used, so nothing is lost silently.

TROUBLESHOOTING
---------------
* Nothing happens / the window never appears: look at data\logs\kekenik.log. Set the environment
  variable RUST_LOG=debug before starting for more detail.
* Windows SmartScreen "Windows protected your PC": the executable is not code-signed. Choose
  "More info" -> "Run anyway". Some antivirus programs flag unsigned portable executables;
  add the folder to the exclusion list if that happens.

KNOWN LIMITATIONS (this build)
------------------------------
* Not verified on every Windows build yet: the terminal (ConPTY needs Windows 10 version 1809 or newer), the language servers and
  Find-in-Files are native, but were developed without a Windows machine - report problems with data\logs\kekenik.log.
* Deleting files is permanent (no Recycle Bin).
* With "Open files dropped from Windows Explorer" enabled (default) Windows does not allow in-app
  drag & drop (reordering tabs, moving files in the Explorer panel). Turn the option off in
  Settings > Advanced and restart if you prefer in-app drag & drop.
* Not code-signed.


C# language server (code completion, diagnostics, go to definition)
-------------------------------------------------------------------
Requirements: the .NET SDK. Install it from https://dotnet.microsoft.com/download (nothing is installed system-wide by Kekenik Code).

Two servers are supported; "Settings > Language Servers" shows the state of both and has the buttons:

* Roslyn Language Server (default when a .NET 10+ runtime is installed): about 65 MB, downloaded from nuget.org
  (package roslyn-language-server.win-x64) into data\tools\roslyn-ls\<version>\ the first time you open a C# file.
  Settings > Language Servers > Roslyn > "Update" downloads the newest version.
* csharp-ls (used with older SDKs 6/7/8, or when you choose it): Settings > Language Servers > csharp-ls > "Install" runs
  "dotnet tool install csharp-ls --tool-path data\tools\csharp-ls"; "Update" runs "dotnet tool update". The same commands are in
  the Command Palette (Find Action): "Install C# Language Server (csharp-ls)", "Update ...".
  If the SDK is missing you get a message with a link to the download page.
* Select a server yourself (offline PCs, company-approved builds): Settings > Language Servers > "Select server folder..." and pick the
  folder that contains Microsoft.CodeAnalysis.LanguageServer.dll (or the extracted package; sub-folders are searched), or "Select
  executable..." for csharp-ls.exe. Turn off "Download language server automatically" to prevent downloads.
* Which one is used: Settings > Language Server > "Language server": auto = Roslyn when a .NET 10+ runtime (or a selected folder) exists, else csharp-ls.
* Memory cap: Settings > Language Server > "Memory cap (MB)" (default 1536, 0 = unlimited) is applied as DOTNET_GCHeapHardLimit plus GC settings that
  favour a small footprint. Every variable can be changed or removed under "Extra server environment" (NAME=value per line, "NAME=" removes one).
  Changing these settings restarts the server.
* Logs: Services > Output > "Language Server" (live), data\logs\kekenik.log (application) and data\lsp-logs\ (server files).
* The editor works without a language server (syntax highlighting, search, terminal, build and run are unaffected).

XAML preview (real WPF rendering)
---------------------------------
tools\xaml-preview\XamlPreviewHost.exe (next to KekenikCode.exe) is a small companion program that renders XAML with the real WPF
engine and returns a picture plus an element map to the editor. It only runs while a preview is open.
* Requires a .NET DESKTOP runtime, version 8 or newer (any newer major version such as 9/10/11 works: the host rolls forward).
  Download "Windows Desktop Runtime" from https://dotnet.microsoft.com/download if it is missing (the .NET SDK includes it).
* Self-check without the editor: open a terminal in tools\xaml-preview and run   XamlPreviewHost.exe --selftest
  It writes selftest.png and selftest.json into the current folder (add  --out C:\some\folder  to choose another one).
* The host is built by an optional, non-blocking CI step ("continue-on-error"). If that step failed, the ZIP simply does not contain
  tools\xaml-preview and everything else works as usual.
* Rendering never runs your project's code. Loading your built assemblies (for local:/third-party controls and design-time
  DataContext) is a separate, opt-in feature and only for trusted workspaces.

Profiler (new in 0.2.0)
-----------------------
tools\profiler-host\ProfilerHost.exe is the engine of the Kekenik Profiler (Tools > Profiler, Ctrl+Alt+Shift+O). It runs only
while you use the profiler. ProfilerHost.version next to it holds its version (also shown in Help > About).
* Requires the .NET runtime 8 or newer (https://dotnet.microsoft.com/download). The apps you profile must be .NET 6 or newer.
* Self-check: in tools\profiler-host run   ProfilerHost.exe --selftest
* Recordings are stored locally (data folder, at most 2 GB). They can contain passwords and personal data from your app:
  think before sharing them. Nothing is uploaded.

Terminal
--------
The terminal is a real console (ConPTY): PowerShell 7, Windows PowerShell, cmd, Git Bash and WSL are detected automatically.
Pick the default in Settings > Terminal.

Themes
------
  data\themes\<theme>\theme.json   one folder per theme (colors of the IDE, editor, per-language syntax, icon variant).
The folder is created with the two default themes (islands-dark, islands-light) on the first start. Edit a theme.json while the
IDE is running and it repaints immediately. Details: docs/THEMES.md.
