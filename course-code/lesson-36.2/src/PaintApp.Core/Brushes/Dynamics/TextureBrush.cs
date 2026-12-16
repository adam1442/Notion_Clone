using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Patterns;

namespace PaintApp.Core.Brushes.Dynamics;

public enum TexturePreset
{
    Noise,
    Weave,
    Dots,

    /// <summary>The pattern was assigned by code (e.g. loaded from an image); changing the preset does not replace it.</summary>
    Custom,
}

/// <summary>
/// Texture, Order 600: modulates the alpha of every dab with a canvas-anchored pattern ("texture each tip").
/// This parameter only decides the per-dab depth; the per-pixel math runs in <see cref="TextureMath"/> (CPU) and the fragment shader (GPU).
/// Our design, not Photoshop's formula.
/// </summary>
public sealed class TextureBrush : BrushParameter<TextureBrush>
{
    private static readonly int DepthChannel = RandomChannel.Of("texture.depth");

    public override int Order => 600;

    public TexturePattern? Pattern { get; set; } = TexturePattern.Noise();

    public TexturePreset Preset
    {
        get;
        set
        {
            field = value;
            Pattern = value switch
            {
                TexturePreset.Noise => TexturePattern.Noise(),
                TexturePreset.Weave => TexturePattern.Weave(),
                TexturePreset.Dots => TexturePattern.Dots(),
                _ => Pattern,
            };
        }
    }

    /// <summary>Pattern pixels to canvas pixels: 2 = every texel covers 2x2 pixels. 0.25 .. 16.</summary>
    public float Scale { get; set => field = Math.Clamp(value, 0.25f, 16f); } = 1f;

    public float Brightness { get; set => field = Math.Clamp(value, -1f, 1f); }

    public float Contrast { get; set => field = Math.Clamp(value, -1f, 1f); }

    public bool Invert { get; set; }

    public TextureMode Mode { get; set; }

    /// <summary>Base depth 0..1 (100% in Photoshop terms).</summary>
    public float Depth { get; set => field = Math.Clamp(value, 0f, 1f); } = 1f;

    /// <summary>Multiplier of <see cref="Depth"/>: Minimum = "Minimum Depth", Jitter = "Depth Jitter", Control = any source.</summary>
    public DynamicValue DepthControl { get; private set; } = new();

    public override TextureBrush Clone()
    {
        TextureBrush copy = base.Clone();
        copy.DepthControl = DepthControl.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context) =>
        dab.TextureDepth = Depth * DepthControl.Evaluate(in context, DepthChannel);
}
