# Kekenik Profiler — user guide

The profiler answers one question: **why is my app slow, frozen or using too much memory?** You press one button, use your
app, and read the answer in plain language.

You need: a .NET 6+ app (WPF, console, …; not .NET Framework), the **.NET 8 runtime or newer**, and a trusted folder.

## 1. Try it on the Playground first (10 minutes)
The Playground is a small WPF app with problems planted on purpose.

1. *Tools ▸ Profiler ▸ Create Profiler Playground…*, pick an empty folder and open it.
2. Open the Profiler (`Ctrl+Alt+Shift+O`), choose the project as the target and press **Record**.
3. In the app, press **Slow report**. Wait until it finishes, then press **Stop** (or wait for the time to run out).
4. Read **Insights**. Each finding says what happened, why it matters, how to fix it, and links to the line of code.
5. Tick **Fix** in the app, record again and compare.

| Button | You should see | Where |
|---|---|---|
| Slow report | the window stops responding (`ui.blocked`) | Freezes, CPU |
| Leaky window | a window kept alive by an event (`leak.event-handler`, Suspected) | Memory (take a snapshot) |
| Timer that never stops | `leak.dispatcher-timer`, Suspected | Memory (take a snapshot) |
| Allocation storm | many allocations or Large Object Heap churn | GC, Memory |
| Exceptions as control flow | `exc.storm` | Events |
| Waiting on async code | `ui.sync-over-async`, Suspected | Freezes |
| Healthy baseline | no problem | Overview |

## 2. "My app is slow"
Record with **Find problems** while you do the slow thing. Start at **Insights**. For details open **CPU**: *Hot spots* lists
the methods that were running or waiting most; *Call tree* shows who called them; *Flame graph* shows the same as a picture.
The times are **wall-clock sample time**: a sleeping or waiting thread also counts. They are not "CPU time".

## 3. "The window freezes"
Open **UI Freezes**. Each row is a stretch in which the UI thread did not process messages, with a likely cause. Freezes are
inferred from samples, so their length is approximate and they are marked **Suspected**.

## 4. "It uses more and more memory"
1. Open **Memory** while the app runs and take a snapshot.
2. Repeat the action you suspect (open and close the window ten times).
3. Take a second snapshot and compare them. Types that only grow are the suspects.
4. Press **Why alive?** to see what holds an object, from a GC root down.

A snapshot pauses your app for a moment. Text stored in your app is hidden in object lists unless you turn on
*Settings ▸ Tools ▸ Profiler ▸ Show text stored in your app’s memory*.

## 5. In the editor
After a recording you get heat bars next to methods, CodeLens lines, entries in *Problems* (source "Profiler") and
*Go to source* from the profiler views. Heat is relative to this recording. Results are marked as old when the file changes.

## 6. On a small PC
With 4 GB of RAM or less (or little free memory) **low-memory mode** turns on: a 32 MB event buffer, 20-second recordings
and snapshots that only count objects per type (no "Why alive?" for those). Change it in Settings if you want the full
detail and have the memory. Only one recording runs at a time.

## 7. Getting honest numbers
* Record a **Release** build. Debug builds are slower in different places.
* "N events lost" means the numbers are a little too low. Record a shorter time.
* Recording slows the app down somewhat: about 10–12 % on a CPU-bound test on a 2-CPU Linux machine (`cpu` and `full`
  presets). Your app may differ. Compare recordings with other recordings, not with a stopwatch.

## 8. Your data
Recordings stay on this PC (at most 2 GB; the oldest are deleted). Nothing is uploaded. Recordings and snapshots can
contain names, file paths, passwords and personal data: **think before you share them**. See [SECURITY.md](SECURITY.md).

Something wrong? [TROUBLESHOOTING.md](TROUBLESHOOTING.md). What it cannot do: [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).
