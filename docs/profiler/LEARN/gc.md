# Understanding the GC in 5 minutes

The garbage collector (GC) frees objects your code no longer uses.

![Objects move from generation 0 to 1 to 2](img/gc.svg)

* New objects start in **Gen 0**. Collecting it is fast.
* Survivors move to Gen 1, then **Gen 2**. Gen 2 collections are expensive.
* Objects of 85 KB or more go to the **Large Object Heap**.

Creating many objects means many collections. Each one can pause your app.

Before (copies the whole text every time):

```csharp
var csv = "";
foreach (var row in rows) csv += row + ";";
```

After:

```csharp
var csv = new StringBuilder();
foreach (var row in rows) csv.Append(row).Append(';');
```

Try it: **Allocation storm** in the Playground.
