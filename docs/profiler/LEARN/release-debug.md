# Release vs Debug

A **Debug** build turns off many compiler optimizations, so you can step through code.

* Debug code is slower, sometimes much slower.
* Objects can live longer, which confuses leak checks.

A **Release** build is what your users run. Measure that one.

The profiler builds your project in Release before it launches it. If you attach to a running Debug app, you see a warning.

```powershell
dotnet run -c Release
```
