namespace PaintApp.Core.Gpu;

/// <summary>
/// The outcome of one GPU self-check (lesson 38). The same checks run in two places: the unit tests (on a headless/software GL context) and the
/// "GPU lab" window of the app (on the user's real GPU), so a mismatch on Windows is reported in the same words as in the lesson.
/// <see cref="MaxDelta"/> is the largest per-channel difference in 8-bit levels (0..255), or -1 when the check is not about pixels.
/// </summary>
public sealed record GpuCheckResult(string Name, bool Passed, string Detail, int MaxDelta = -1, byte[]? Image = null, int ImageWidth = 0, int ImageHeight = 0)
{
    public override string ToString() => $"{(Passed ? "PASS" : "FAIL")}  {Name}  {Detail}";
}
