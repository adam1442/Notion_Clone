#!/usr/bin/env python3
"""Lesson 43 mutation check: break one line of the Core, run the pen tests + self-check, expect a failure, restore the file."""
import subprocess, sys, os
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "course-code", "lesson-43")
C = "src/PaintApp.Core/"
M = [
 ("M1 lock boundary >= to >", C+"Brushes/Engine/InitialDirectionTracker.cs", "arcLengthAtEnd >= LockDistance", "arcLengthAtEnd > LockDistance"),
 ("M2 tracker never freezes", C+"Brushes/Engine/InitialDirectionTracker.cs", "if (IsLocked) return;", ""),
 ("M3 interpolator never observes", C+"Brushes/StrokeInterpolator.cs", "        _initial.Observe(_direction, _distance + length);\n", ""),
 ("M4 Begin forgets Reset", C+"Brushes/StrokeInterpolator.cs", "        _initial.Reset();\n", ""),
 ("M5 zero-length move drops the wheel", C+"Brushes/StrokeInterpolator.cs", ", Wheel = to.Wheel };", " };"),
 ("M6 straight segment: wheel not lerped", C+"Brushes/StrokeInterpolator.cs", "float.Lerp(_last.Wheel, to.Wheel, t));", "_last.Wheel);"),
 ("M7 smoothed segment: wheel not lerped", C+"Brushes/StrokeInterpolator.cs", "float.Lerp(from.Wheel, to.Wheel, t));", "from.Wheel);"),
 ("M8 Wheel source reads pressure", C+"Brushes/Dynamics/ControlSource.cs", "Math.Clamp(c.Point.Wheel, 0f, 1f)", "Math.Clamp(c.Point.Pressure, 0f, 1f)"),
 ("M9 InitialDirection source reads Direction", C+"Brushes/Dynamics/ControlSource.cs", "Wrap01(c.InitialDirection / MathF.Tau)", "Wrap01(c.Direction / MathF.Tau)"),
 ("M10 duplicate ids allowed", C+"Brushes/Dynamics/ControlSource.cs", "if (id < old.Length && old[id] is not null) throw", "if (false) throw"),
 ("M11 Pose ignores the wheel override", C+"Brushes/Dynamics/BrushPose.cs", "Wheel = OverrideWheel ? Wheel : point.Wheel,", "Wheel = point.Wheel,"),
 ("M12 Sanitized: NaN wheel gives 0", C+"Input/PenSample.cs", "Unit(Wheel, 1f)", "Unit(Wheel, 0f)"),
 ("M13 Mouse is default(PenSample)", C+"Input/PenSample.cs", "new(1f, 0f, 0f, 1f);", "default;"),
 ("M14 context loses InitialDirection", C+"Brushes/StrokeInterpolator.cs", ", InitialDirection: _initial.Direction)", ")"),
 ("M15 built-ins can be unregistered", C+"Brushes/Dynamics/ControlSource.cs", " || Enum.IsDefined(source)", ""),
 ("M16 Off can be registered", C+"Brushes/Dynamics/ControlSource.cs", "if (id < 1 || id > MaxId)", "if (id < 0 || id > MaxId)"),
]
only = sys.argv[1:] 
caught = 0
for name, path, old, new in M:
    if only and name.split()[0] not in only: continue
    full = os.path.join(root, path)
    src = open(full, encoding="utf8").read()
    assert src.count(old) == 1, (name, src.count(old))
    open(full, "w", encoding="utf8").write(src.replace(old, new))
    try:
        r = subprocess.run(["dotnet", "test", "tests/PaintApp.Core.Tests", "-nologo", "--filter", "FullyQualifiedName~PenControlTests|FullyQualifiedName~SelfCheckTests"], cwd=root, capture_output=True, text=True)
        out = r.stdout + r.stderr
        verdict = "CAUGHT" if r.returncode != 0 else "SURVIVED"
        if "error CS" in out: verdict = "COMPILE-ERROR(not counted)"
        if verdict == "CAUGHT": caught += 1
        print(f"{name}: {verdict}", flush=True)
    finally:
        open(full, "w", encoding="utf8").write(src)
print(f"caught {caught} of {len(M)}")
