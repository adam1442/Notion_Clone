# Profiler feasibility report — NOT AVAILABLE

**This file is a placeholder. It is not the feasibility report.**

Agent 01 was asked to copy the Persian report verbatim from
`https://raw.githubusercontent.com/adam1442/upload-website/files/u/1798217874219/profiler-data.md`.
The download returned **HTTP 404**: the `files` branch of that repository contains only `README.md`, and its latest
commit is "reset storage". Nothing was reconstructed or translated from memory.

**Owner action:** paste the original report over this file.

Until then, these conclusions (quoted from the relay brief) are binding:

* The profiler is a **built-in plugin** (only built-ins may use `process.spawn`). The engine is a **separate .NET
  console app** (`tools/ProfilerHost`), started only when needed, speaking JSON lines over stdin/stdout.
* Raw data comes from the runtime and Microsoft libraries (`Microsoft.Diagnostics.NETCore.Client`,
  `Microsoft.Diagnostics.Tracing.TraceEvent`, `Microsoft.Diagnostics.Runtime` 4.x). The risk is in **aggregation and
  interpretation**, so test against fixtures with known answers.
* Accuracy traps: `dotnet-sampled-thread-time` estimates wall-clock, not CPU time; never assume a sampling rate; always
  surface lost events; a heap snapshot perturbs the app and may be partial; ClrMD stacks of live processes are not
  reliable (use it for heap objects, take stacks from EventPipe); host architecture must match the target; warn on Debug
  builds; recursion must not double-count inclusive time; heuristics are labelled **"Suspected"**.
