using System.Numerics;

namespace PaintApp.Core.Layers;

public enum MaskFill
{
    /// <summary>White: everything shows (Photoshop: "Reveal All").</summary>
    RevealAll,

    /// <summary>Black: everything is hidden ("Hide All").</summary>
    HideAll,
}

/// <summary>
/// A layer mask is just another surface of the document size. That is deliberate: the brush, the eraser and the undo patches
/// (<c>PixelPatchCommand</c>) already know how to change an <see cref="ILayerSurface"/>, so painting on a mask needs no new code.
/// Our rule: the visible amount at a pixel is the LUMA of the mask's premultiplied color
/// (white = 1, black = 0, gray = in between; a transparent mask pixel is 0, i.e. hidden).
/// </summary>
public sealed class LayerMask(ILayerSurface surface)
{
    public ILayerSurface Surface { get; internal set; } = surface;   // lesson 37: see Layer.Surface

    /// <summary>A disabled mask is kept but ignored when drawing (Photoshop: "Disable Layer Mask").</summary>
    public bool Enabled { get; set; } = true;

    /// <summary>0..1 from one premultiplied mask pixel (Rec. 709 weights; for gray R = G = B this is just the gray value).</summary>
    public static float Coverage(Vector4 premultiplied) =>
        Math.Clamp(0.2126f * premultiplied.X + 0.7152f * premultiplied.Y + 0.0722f * premultiplied.Z, 0f, 1f);

    /// <summary>Premultiplied RGBA8 of a uniform opaque mask (white or black); one byte order fits every surface because all pixels are equal.</summary>
    public static byte[] SolidPixels(int width, int height, MaskFill fill)
    {
        var data = new byte[checked(width * height * 4)];
        for (int i = 0; i < data.Length; i += 4)
        {
            byte v = fill == MaskFill.RevealAll ? (byte)255 : (byte)0;
            data[i] = v;
            data[i + 1] = v;
            data[i + 2] = v;
            data[i + 3] = 255;
        }

        return data;
    }
}
