using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Core.Brushes;

/// <summary>
/// Holds the current brush and switches to another one (a preset, lesson 16). With <see cref="ProtectTexture"/> on, a new brush whose
/// Texture is enabled keeps the current texture's pattern and scale (its own depth, mode, brightness... are kept), like Photoshop's idea of
/// "Protect Texture" described in Adobe's help (not checked against a live Photoshop). The preset passed in is never modified.
/// </summary>
public sealed class BrushSelector(BrushSettings initial)
{
    public BrushSettings Current { get; private set; } = initial;

    public bool ProtectTexture { get; set; }

    public BrushSettings Select(BrushSettings preset)
    {
        BrushSettings next = preset.Clone();
        TextureBrush? mine = Current.Parameters.TryGet<TextureBrush>();
        TextureBrush? theirs = next.Parameters.TryGet<TextureBrush>();
        if (ProtectTexture && mine is { Pattern: not null } && theirs is { Enabled: true })
        {
            theirs.Preset = mine.Preset;   // the setter regenerates built-in patterns...
            theirs.Pattern = mine.Pattern; // ...so take the exact pattern afterwards (this also covers Custom)
            theirs.Scale = mine.Scale;
        }

        Current = next;
        return next;
    }
}
