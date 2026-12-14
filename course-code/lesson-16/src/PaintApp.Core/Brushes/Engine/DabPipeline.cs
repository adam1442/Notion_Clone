using System.Numerics;

namespace PaintApp.Core.Brushes.Engine;

/// <summary>Turns one pen sample into one or more dabs by running the brush's enabled stages in order.</summary>
public static class DabPipeline
{
    /// <summary>Upper bound for DabDraft.Count (protects the GPU buffer from absurd values).</summary>
    public const int MaxCopies = 64;

    /// <returns>The diameter of copy 0, which drives the spacing to the next dab.</returns>
    public static float Emit(BrushSettings brush, in DabContext context, List<Dab> output)
    {
        IReadOnlyList<IDabStage> stages = brush.Parameters.Stages;
        float pressure = context.Point.Pressure;
        var foreground = new Vector3(brush.Color.X, brush.Color.Y, brush.Color.Z);
        float spacingDiameter = 1f;
        int count = 1;

        for (int copy = 0; copy < count; copy++)
        {
            DabContext current = context with { Copy = copy };
            var draft = new DabDraft(context.Point.Position, brush.DiameterAt(pressure), brush.FlowAt(pressure), foreground);

            for (int i = 0; i < stages.Count; i++)
            {
                IDabStage stage = stages[i];
                if (stage.Enabled) stage.Apply(ref draft, in current);
            }

            Dab dab = draft.ToDab();
            output.Add(dab);

            if (copy == 0)
            {
                spacingDiameter = dab.Diameter;
                count = Math.Clamp(draft.Count, 1, MaxCopies);
            }
        }

        return spacingDiameter;
    }
}
