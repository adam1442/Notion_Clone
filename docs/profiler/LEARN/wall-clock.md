# Wall-clock vs CPU time

The profiler shows **wall-clock sample time**: where each thread was, moment by moment.

* A thread that **computes** shows up.
* A thread that **sleeps or waits** shows up too.

So a method at the top of the list is not always burning the processor. It may only be waiting.

```csharp
Thread.Sleep(2000);                          // lots of sample time, almost no CPU
for (var i = 0; i < 1e9; i++) total += i;    // lots of sample time and CPU
```

**CPU usage %** is different: it is a counter measured by the runtime.
