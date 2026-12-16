#!/usr/bin/env python3
"""Lesson 42 mutation check: put one bug at a time into the lab and see whether PerfLabTests/SelfCheckTests notice.
usage: python3 scripts/mutate42.py <from> <to>   (indexes into MUTANTS; run from the project root)"""
import subprocess, sys, os, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "course-code", "lesson-42")
C = "src/PaintApp.Core/"
MUTANTS = [
 ("M1 median of an even count takes only the upper middle", C+"Perf/PerfStats.cs", "(sorted[n / 2 - 1] + sorted[n / 2]) / 2.0", "sorted[n / 2]"),
 ("M2 percentile rounds the rank down", C+"Perf/PerfStats.cs", "Math.Ceiling(p * sorted.Length)", "Math.Floor(p * sorted.Length)"),
 ("M3 bytes = counter after, not the difference", C+"Perf/PerfRunner.cs", "bytes[i] = allocatedAfter - allocatedBefore;", "bytes[i] = allocatedAfter;"),
 ("M4 warm-up stops as soon as EITHER condition holds", C+"Perf/PerfRunner.cs", "if (enoughRuns && longEnough) break;", "if (enoughRuns || longEnough) break;"),
 ("M5 comparer ignores the machine", C+"Perf/PerfComparer.cs", "TimeVerdict time = !sameMachine ? TimeVerdict.NotComparable", "TimeVerdict time = false ? TimeVerdict.NotComparable"),
 ("M6 comparer forgets the absolute allowance", C+"Perf/PerfComparer.cs", "old.BytesPerRun * (1.0 + tol.AllocRatio) + tol.AllocBytes ? AllocVerdict.More", "old.BytesPerRun * (1.0 + tol.AllocRatio) ? AllocVerdict.More"),
 ("M7 slower threshold off by one (>=)", C+"Perf/PerfComparer.cs", "timeRatio > 1.0 + tol.TimeRatio ? TimeVerdict.Slower", "timeRatio >= 1.0 + tol.TimeRatio ? TimeVerdict.Slower"),
 ("M8 baseline reader skips the schema check", C+"Perf/PerfBaseline.cs", "if (baseline.Schema != CurrentSchema)", "if (false)"),
 ("M9 cancel does not reset the meter", C+"Threading/StrokeWorker.cs", "_runner.Cancel();\n                        _meter.Reset();", "_runner.Cancel();"),
 ("M10 meter keeps the LAST step, not the worst", C+"Perf/StrokeMeter.cs", "_maxStepMs = Math.Max(_maxStepMs, ms);", "_maxStepMs = ms;"),
 ("M11 meter does not clamp a negative allocation", C+"Perf/StrokeMeter.cs", "Math.Max(0L, _allocated() - mark.Allocated)", "(_allocated() - mark.Allocated)"),
 ("M12 the stroke case forgets to Undo", C+"Perf/PerfCatalog.cs", "public void Run() => Paint().Command?.Undo();", "public void Run() => Paint();"),
 ("M13 the stroke path ignores the seed", C+"Perf/PerfCatalog.cs", "Random rng = RandomFor(seed, 17);\n            float phase = seed % 7;", "Random rng = RandomFor(0, 17);\n            float phase = 0;"),
 ("M14 budget check uses >=", C+"Perf/PerfBudget.cs", "r.BytesPerRun > budget.MaxBytesPerRun", "r.BytesPerRun >= budget.MaxBytesPerRun"),
 ("M15 the worker publishes the metrics AFTER queuing Finished", C+"Threading/StrokeWorker.cs", "Volatile.Write(ref _lastStroke, _meter.Finish(mark));   // before ToUi: the UI thread may run Finished at once\n                        measured = true;\n                        ToUi(() => Finished?.Invoke(outcome));", "StrokeMetrics done = _meter.Finish(mark);\n                        measured = true;\n                        ToUi(() => Finished?.Invoke(outcome));\n                        System.Threading.Thread.Sleep(30);\n                        Volatile.Write(ref _lastStroke, done);"),
]
lo, hi = int(sys.argv[1]), int(sys.argv[2])
env = dict(os.environ, PATH=os.path.expanduser("~/.dotnet")+":"+os.environ["PATH"], DOTNET_CLI_TELEMETRY_OPTOUT="1", DOTNET_NOLOGO="1")
caught = 0
for i in range(lo, hi):
    name, path, old, new = MUTANTS[i]
    full = os.path.join(ROOT, path)
    src = open(full, encoding="utf8").read()
    if old not in src:
        print(f"{name}: PATTERN NOT FOUND"); continue
    open(full, "w", encoding="utf8").write(src.replace(old, new, 1))
    try:
        r = subprocess.run(["dotnet","test","tests/PaintApp.Core.Tests","-c","Release","--filter","FullyQualifiedName~PerfLabTests|FullyQualifiedName~SelfCheckTests"],
                           cwd=ROOT, env=env, capture_output=True, text=True, timeout=300)
        out = r.stdout + r.stderr
        m = re.search(r"Failed:\s+(\d+), Passed:\s+(\d+)", out)
        built = "error CS" not in out
        if not built: print(f"{name}: DID NOT COMPILE")
        elif m and int(m.group(1)) > 0: print(f"{name}: CAUGHT ({m.group(1)} failing)"); caught += 1
        else: print(f"{name}: SURVIVED")
    finally:
        open(full, "w", encoding="utf8").write(src)
print("caught", caught, "of", hi - lo)
