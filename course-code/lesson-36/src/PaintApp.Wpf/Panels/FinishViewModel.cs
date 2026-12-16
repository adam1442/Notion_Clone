using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Finish;

namespace PaintApp.Wpf.Panels;

/// <summary>Exposes the five "other" groups of one brush (and the Protect Texture switch) to XAML. <c>Get&lt;T&gt;()</c> creates a disabled group on first use.</summary>
public sealed class FinishViewModel(BrushSettings brush, BrushSelector selector)
{
    public WetEdges Wet { get; } = brush.Get<WetEdges>();

    public BuildUp Build { get; } = brush.Get<BuildUp>();

    public NoiseBrush Noise { get; } = brush.Get<NoiseBrush>();

    public BrushPose Pose { get; } = brush.Get<BrushPose>();

    public BrushSelector Selector { get; } = selector;
}
