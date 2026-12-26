# Fixing UI freezes in WPF

One thread draws the window and handles clicks. While it is busy, the window is frozen.

![The UI thread is blocked while it does work that belongs on a background thread](img/freeze.svg)

Before:

```csharp
var report = BuildReport();                 // heavy work on the UI thread
var data = LoadAsync().Result;              // waits, can even deadlock
```

After:

```csharp
var report = await Task.Run(BuildReport);   // background thread
var data = await LoadAsync();               // window stays responsive
```

Freeze findings say **Suspected** because they come from samples of the UI thread.

Try it: **Slow report** and **Waiting on async code** in the Playground.
