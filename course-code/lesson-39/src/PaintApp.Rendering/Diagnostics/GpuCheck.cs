using PaintApp.Core.Gpu;

namespace PaintApp.Rendering.Diagnostics;

/// <summary>One named GPU self-check. <see cref="Lesson"/> is the lesson that introduced it (for the report). <see cref="Run"/> must be called with a GL context current.</summary>
public sealed record GpuCheck(string Name, string Lesson, Func<GpuCheckResult> Run);
