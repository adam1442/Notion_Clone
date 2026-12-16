#!/usr/bin/env python3
"""Manual mutation check for lesson 23 (one-off, kept for reproducibility). Usage: DOTNET=/tmp/dotnet/dotnet python3 scripts/mutate23.py
Each mutation edits one line of the Core code, runs only VectorTests, expects at least one failure, then restores the file."""
import os, subprocess, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "course-code", "lesson-23")
V = "src/PaintApp.Core/Vector/"
M = [
 ("join outer side flipped", V+"Stroker.cs", "float side = cross > 0f ? -1f : 1f;", "float side = cross > 0f ? 1f : -1f;"),
 ("miter limit comparison", V+"Stroker.cs", "if (ratio <= miterLimit)", "if (ratio >= miterLimit)"),
 ("kappa wrong", V+"ShapeFactory.cs", "Kappa = 0.5522847498f", "Kappa = 0.5f"),
 ("Wang constant 10x too small", V+"VectorPath.cs", "0.75f * m / MathF.Max", "0.075f * m / MathF.Max"),
 ("fill rule inverted", V+"ContourFill.cs", "rule == FillRule.EvenOdd ? (winding & 1) != 0 : winding != 0", "rule != FillRule.EvenOdd ? (winding & 1) != 0 : winding != 0"),
 ("dash phase loop reverted", V+"Stroker.cs", "while (phase > 0f && phase >= cycle[index])", "while (phase >= cycle[index])"),
 ("Over arguments swapped", V+"VectorRenderer.cs", "image[y * width + x] = PixelCompositor.Over(color.Premultiplied(cov / 255f), image[y * width + x]);", "image[y * width + x] = PixelCompositor.Over(image[y * width + x], color.Premultiplied(cov / 255f));"),
 ("edit may change id", V+"VectorSceneEditor.cs", "change(current) with { Id = id }", "change(current)"),
 ("square cap too short", V+"Stroker.cs", "end + n * hw + outward * hw, end - n * hw + outward * hw", "end + n * hw + outward * hw * 0.5f, end - n * hw + outward * hw * 0.5f"),
 ("locked layer ignored", V+"VectorRenderer.cs", "if (layer.Locked) return new(StrokeCommitStatus.LayerLocked, null);", ""),
 ("SDF ramp shifted", V+"ShapeSdf.cs", "Math.Clamp(0.5f - distance", "Math.Clamp(0.0f - distance"),
 ("odd dash pattern not repeated", V+"Stroker.cs", "pattern.Count % 2 == 1 ? [.. pattern, .. pattern]", "pattern.Count % 2 == 1 ? [.. pattern]"),
 ("stroke scaled twice (width x2)", V+"VectorModel.cs", "public StrokeGeometry Geometry => new(StrokeWidth,", "public StrokeGeometry Geometry => new(StrokeWidth * 2,"),
 ("rounded rect radius not clamped", V+"ShapeFactory.cs", "float rx = Math.Clamp(radiusX, 0f, width / 2f), ry = Math.Clamp(radiusY, 0f, height / 2f);", "float rx = radiusX, ry = radiusY;"),
]
dotnet = os.environ.get("DOTNET", "dotnet")
caught = 0
for name, path, old, new in M:
    full = os.path.join(root, path)
    src = open(full, encoding="utf8").read()
    if old not in src:
        print("MISSING pattern:", name); continue
    open(full, "w", encoding="utf8").write(src.replace(old, new, 1))
    try:
        r = subprocess.run([dotnet, "test", "tests/PaintApp.Core.Tests", "-nologo", "--filter", "FullyQualifiedName~VectorTests"], cwd=root, capture_output=True, text=True)
        out = r.stdout + r.stderr
        killed = r.returncode != 0
        caught += killed
        print(("CAUGHT  " if killed else "SURVIVED"), name)
    finally:
        open(full, "w", encoding="utf8").write(src)
print(f"{caught}/{len(M)} caught")
