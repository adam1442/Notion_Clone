# Fixing UI freezes in WPF

One thread draws the window and handles clicks. While it is busy, the window is frozen.

![The UI thread is blocked while it does work that belongs on a background thread](img/freeze.svg)

Before:

```csharp
// heavy work on the UI thread
var report = BuildReport();
// waits, and can even deadlock
var data = LoadAsync().Result;
```

After:

```csharp
// runs on a background thread
var report = await Task.Run(BuildReport);
// the window stays responsive
var data = await LoadAsync();
```

Freeze findings say **Suspected** because they come from samples of the UI thread.

Try it: **Slow report** and **Waiting on async code** in the Playground.
