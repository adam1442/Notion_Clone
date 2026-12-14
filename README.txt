CSharp GPU paint Academy v1.0.0 — prepared Windows portable build project

This ZIP contains the prepared Tauri v2 project, not a compiled Windows executable. The Linux build sandbox could not finish its two Windows cross-compile attempts within the available run limits. Follow README-PORTABLE-BUILD.md to build the portable x64 EXE with GitHub Actions.

If the app does not start after building, install the Evergreen WebView2 Runtime from Microsoft. The application does not bundle an installer. Once built, it is portable: no installer, administrator rights, or registry writes are required; delete the EXE or containing folder to remove it.
