#!/usr/bin/env python3
"""Manual mutation check for lesson 24 (one-off, kept for reproducibility). Usage: DOTNET=/tmp/dotnet/dotnet python3 scripts/mutate24.py
Each mutation edits one line of the Core code, runs only PenTests, expects at least one failure, then restores the file."""
import os, subprocess, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "course-code", "lesson-24")
V = "src/PaintApp.Core/Vector/"
M = [
 ("split handles swapped", V+"AnchorEditing.cs", "inserted = new Anchor(s, r0 - s, r1 - s, AnchorKind.Smooth);", "inserted = new Anchor(s, r1 - s, r0 - s, AnchorKind.Smooth);"),
 ("neighbour handle not shortened", V+"AnchorEditing.cs", "a = a with { HandleOut = q0 - p0 };", "a = a with { HandleOut = p1 - p0 };"),
 ("drag threshold inverted", V+"PenTool.cs", "offset.Length() < dragThreshold", "offset.Length() > dragThreshold"),
 ("close radius inverted", V+"PenTool.cs", "Length() <= closeRadius", "Length() >= closeRadius"),
 ("smooth handle not opposite", V+"AnchorEditing.cs", "-Vector2.Normalize(offset) * other.Length()", "Vector2.Normalize(offset) * other.Length()"),
 ("catmull-rom divisor", V+"AnchorEditing.cs", "hasPrevious && hasNext ? 6f : 3f", "hasPrevious && hasNext ? 3f : 3f"),
 ("delete keeps 1 anchor", V+"AnchorEditing.cs", "if (path.Count <= 2) return null;", "if (path.Count <= 1) return null;"),
 ("edit forgets the path", V+"AnchorEditing.cs", "Anchors = edited, Path = edited.ToVectorPath()", "Anchors = edited"),
 ("insert index on closing segment", V+"AnchorEditing.cs", "list.Insert(ia + 1, inserted);", "list.Insert(ib, inserted);"),
 ("zero handles are hit", V+"AnchorEditing.cs", "if (a.HandleIn != Vector2.Zero && (a.AbsoluteIn", "if ((a.AbsoluteIn"),
 ("finish with one anchor", V+"PenTool.cs", "_path.Count >= 2 ? _path : null", "_path.Count >= 1 ? _path : null"),
 ("line test uses ||", V+"AnchorPath.cs", "a.HandleOut == Vector2.Zero && c.HandleIn == Vector2.Zero", "a.HandleOut == Vector2.Zero || c.HandleIn == Vector2.Zero"),
 ("move anchor ignores delta", V+"AnchorEditing.cs", "Position = path.Anchors[index].Position + delta", "Position = path.Anchors[index].Position"),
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
        r = subprocess.run([dotnet, "test", "tests/PaintApp.Core.Tests", "-nologo", "--filter", "FullyQualifiedName~PenTests"], cwd=root, capture_output=True, text=True)
        out = r.stdout + r.stderr
        killed = r.returncode != 0
        caught += killed
        print(("CAUGHT  " if killed else "SURVIVED"), name)
    finally:
        open(full, "w", encoding="utf8").write(src)
print(f"{caught}/{len(M)} caught")
