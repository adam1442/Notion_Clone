using System.Windows;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Smudge;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Wpf.Panels;

namespace PaintApp.Wpf;

public partial class MainWindow
{
    /// <summary>The live brush that the parameter panels edit (<see cref="IBrushHost"/>).</summary>
    public BrushSettings Brush => _brush;

    private BrushSelector _selector = null!;

    private void BindFinishPanel() => ((BrushPanels)BrushPanelsHost.Content).BindFinish(_brush, _selector);

    private void WireBrushPanels()
    {
        _selector = new BrushSelector(_brush);              // lesson 32d: presets go through it, so "Protect texture" works
        BrushPanelsHost.Content = new BrushPanels();
        BindFinishPanel();
        PresetPanelView.Bind(() => { ApplyUiToBrush(); return _brush.Clone(); }, ApplyPreset);
        DefineBrushView.GetSelection = () => _selection.Current;
        DefineBrushView.GetActiveSurface = () => ActiveLayer()?.Surface;
        DefineBrushView.RowOrder = SurfaceRowOrder.TopFirst;
        DefineBrushView.TipCreated += tip =>
        {
            TipShape shape = _brush.Get<TipShape>();
            shape.Kind = TipKind.Image;
            shape.Image = tip;
            Status("Brush tip created from the selection.");
        };
    }

    /// <summary>A preset replaces the live brush; panels are rebuilt so they bind to the new parameter objects, and the option sliders follow.</summary>
    private void ApplyPreset(BrushSettings preset)
    {
        _brush = _selector.Select(preset);                  // a clone; keeps the current texture when Protect texture is on
        BrushPanelsHost.Content = new BrushPanels();
        BindFinishPanel();
        _ready = false;
        SizeSlider.Value = Math.Clamp(_brush.Diameter, SizeSlider.Minimum, SizeSlider.Maximum);
        HardnessSlider.Value = _brush.Hardness;
        OpacitySlider.Value = Math.Clamp(_brush.Opacity, OpacitySlider.Minimum, 1);
        FlowSlider.Value = Math.Clamp(_brush.Flow, FlowSlider.Minimum, 1);
        _ready = true;
        UpdateOptionTexts();
        Status("Preset applied.");
    }

    private void ApplyUiToBrush()
    {
        _brush.Diameter = (float)SizeSlider.Value;
        _brush.Hardness = (float)HardnessSlider.Value;
        _brush.Opacity = (float)OpacitySlider.Value;
        _brush.Flow = (float)FlowSlider.Value;
        _brush.Color = _colors.Foreground.ToVector4();
        _brush.Mode = BrushMode.Paint;
    }

    /// <summary>A copy of the brush for ONE stroke, configured for the active tool (the live brush is never changed by switching tools).</summary>
    private BrushSettings BrushForTool()
    {
        ApplyUiToBrush();
        BrushSettings b = _brush.Clone();
        SmudgeBrush smudge = b.Get<SmudgeBrush>();
        if (_tool == ToolKind.Smudge)
        {
            smudge.Enabled = true;
            smudge.Strength = (float)StrengthSlider.Value;
            smudge.FingerPainting = FingerCheck.IsChecked == true;
        }
        else
        {
            smudge.Enabled = false;     // a preset may have it on; only the Smudge tool smudges
            if (_tool == ToolKind.Eraser) b.Mode = BrushMode.Erase;
        }

        return b;
    }

    private void OnOptionChanged(object sender, RoutedPropertyChangedEventArgs<double> e)
    {
        if (_ready) UpdateOptionTexts();
    }

    private void UpdateOptionTexts()
    {
        SizeText.Text = $"{SizeSlider.Value:0} px";
        HardnessText.Text = $"{HardnessSlider.Value:P0}";
        OpacityText.Text = $"{OpacitySlider.Value:P0}";
        FlowText.Text = $"{FlowSlider.Value:P0}";
        StrengthText.Text = $"{StrengthSlider.Value:P0}";
        StrokeWidthText.Text = $"{StrokeWidthSlider.Value:0} px";
        SidesText.Text = $"{SidesSlider.Value:0}";
        InnerText.Text = $"{InnerSlider.Value:P0}";
        CornerText.Text = $"{CornerSlider.Value:0} px";
    }

    private ShapeOptions ShapeOpts() =>
        new((int)SidesSlider.Value, (int)SidesSlider.Value, (float)InnerSlider.Value, (float)CornerSlider.Value);
}
