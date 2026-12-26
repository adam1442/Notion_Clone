# Reading a flame graph

![Three levels of boxes; a wide box took more time](img/flame.svg)

* Each box is a method. The box above it was called by it.
* **Width** is the share of samples. Wider means more time.
* Left to right is **not** time order.
* Look for wide boxes near the top: that is where the time is spent.

*Self* time is spent in the method itself. *Total* time includes the methods it calls.

Try it: run **Slow report** in the Playground and find `BuildReportPage`.
