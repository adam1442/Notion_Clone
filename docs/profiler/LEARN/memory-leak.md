# Finding a memory leak step by step

In .NET a leak is an object you are done with that something still points to.

![A static event points to a delegate, which points to a closed window](img/leak.svg)

1. Start your app and open the **Memory** page.
2. Take a snapshot.
3. Open and close the suspicious window ten times.
4. Take a second snapshot and press **Compare**.
5. A type that grew by ten is your suspect. Open **Why is it alive?**

Before:

```csharp
AppEvents.SettingsChanged += OnSettingsChanged;   // never removed
```

After:

```csharp
AppEvents.SettingsChanged += OnSettingsChanged;
Closed += (_, _) => AppEvents.SettingsChanged -= OnSettingsChanged;
```

The same applies to a `DispatcherTimer`: call `Stop()` when its view goes away.

Try it: **Leaky window** and **Timer that never stops** in the Playground.
