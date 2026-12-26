# Kekenik Profiler — troubleshooting

The profiler log is behind **Show log** in the Profiler window (it is the host's stderr; it stays on this PC).

| Symptom | Likely cause | What to do |
|---|---|---|
| "The profiler component was not found" | `tools\profiler-host\ProfilerHost.exe` is missing next to `KekenikCode.exe` | Unzip the whole portable package again, or set *Settings ▸ Tools ▸ Profiler ▸ Profiler component*. |
| "needs the .NET 8 runtime (or newer)" | No suitable runtime | Install it from <https://dotnet.microsoft.com/download/dotnet/8.0>, press **Restart profiler**. To force a runtime, set `DOTNET_ROLL_FORWARD` (for example `LatestMajor`) for Kekenik Code. |
| "could not start" + antivirus hint | The exe is blocked or quarantined | Look at the antivirus history; allow the Kekenik Code folder. |
| "stopped several times in a row" | Host crashes repeatedly | Open the log, then **Restart profiler**. Report the log. |
| "does not match" / protocol version | The host is older than the IDE (partial update) | Replace the whole folder with one portable ZIP. |
| "Another Kekenik Code window is already recording" (`E_BUSY`) | One recording per user at a time | Stop it in the other window. A crashed host releases the lock by itself. |
| Access denied (`E_ACCESS_DENIED`) | The app runs as administrator or another user | Run the app and Kekenik Code the same way. |
| "x86 … but the profiler is x64" (`E_ARCH_MISMATCH`) | 32-bit app; no x86 host is shipped | Build the app for x64 (or AnyCPU without *Prefer 32-bit*). |
| "Only .NET 6 or newer" | .NET Framework or .NET Core 3.x app | Not supported. |
| Nothing recorded / almost empty | The app was idle, ended early, or the wrong process was chosen | Use the app during the recording; pick the app process (not `dotnet run`); for start-up use **Startup**. |
| No link to source code | No PDB next to the dll, or the code changed since the build | Build with `<DebugType>portable</DebugType>` (default), rebuild, record again. Framework code has no links. |
| "Built in Debug" warning | Debug build | Record a Release build. |
| Recording is marked **Incomplete** / partial | The host or PC stopped during it, or the disk filled up | The first part is kept. Record again after freeing space. |
| "session file is damaged" | Truncated or corrupt files | The analysis cache is rebuilt automatically from the trace; if the trace itself is damaged, record again. |
| Snapshot refused: low memory or disk | The pre-flight check | Close other programs, or use low-memory mode (type counts only). |
| Object lists show `"•••" (hidden)` | Text values are hidden by default | Settings ▸ Tools ▸ Profiler ▸ *Show text stored in your app’s memory*. |
| The IDE (WebView2) uses a lot of memory | Large views stay open | Close the Profiler window; open one heavy view at a time; delete old sessions. |
| The app stays frozen after the profiler was killed during a **Startup** recording | The runtime was still waiting to be resumed | End the app in Task Manager and start it again. |
