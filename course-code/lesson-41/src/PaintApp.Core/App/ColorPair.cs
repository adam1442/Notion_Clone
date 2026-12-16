using System.Numerics;
using PaintApp.Core.Vector;

namespace PaintApp.Core.App;

/// <summary>An opaque-or-not 8-bit sRGB color, straight (non-premultiplied) alpha.</summary>
public readonly record struct Rgba8(byte R, byte G, byte B, byte A = 255)
{
    public static Rgba8 Black => new(0, 0, 0);

    public static Rgba8 White => new(255, 255, 255);

    /// <summary>Straight float color 0..1 (what <c>BrushSettings.Color</c> holds).</summary>
    public Vector4 ToVector4() => new(R / 255f, G / 255f, B / 255f, A / 255f);

    public static Rgba8 FromVector4(Vector4 v) =>
        new(ToByte(v.X), ToByte(v.Y), ToByte(v.Z), ToByte(v.W));

    public VectorColor ToVectorColor() => new(R, G, B, A);

    public string ToHex() => $"#{R:X2}{G:X2}{B:X2}{(A == 255 ? "" : A.ToString("X2"))}";

    private static byte ToByte(float v) => (byte)MathF.Round(Math.Clamp(v, 0f, 1f) * 255f);
}

/// <summary>Foreground/background colors of the toolbox (the pair every paint program has). The UI widgets are PixiEditor.ColorPicker controls bound to these two values.</summary>
public sealed class ColorPair
{
    public Rgba8 Foreground
    {
        get;
        set
        {
            if (field == value) return;
            field = value;
            Changed?.Invoke();
        }
    } = Rgba8.Black;

    public Rgba8 Background
    {
        get;
        set
        {
            if (field == value) return;
            field = value;
            Changed?.Invoke();
        }
    } = Rgba8.White;

    public event Action? Changed;

    public void Swap() => (Foreground, Background) = (Background, Foreground);

    public void Reset() => (Foreground, Background) = (Rgba8.Black, Rgba8.White);
}
