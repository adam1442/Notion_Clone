using System.Numerics;
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>Scattering, Order 300: offsets each dab from the stroke path and can emit several dabs per point.</summary>
public sealed class Scattering : BrushParameter<Scattering>
{
    public const int MaxCount = 16;
    public const float MaxScatter = 10f;

    private static readonly int PerpChannel = RandomChannel.Of("scatter.perp");
    private static readonly int AlongChannel = RandomChannel.Of("scatter.along");
    private static readonly int CountChannel = RandomChannel.Of("scatter.count");
    private static readonly int AmountChannel = RandomChannel.Of("scatter.amount");

    public override int Order => 300;

    /// <summary>Maximum distance as a multiple of the dab diameter (0..10; 1 = up to one diameter either side).</summary>
    public float Scatter
    {
        get;
        set => field = Math.Clamp(value, 0f, MaxScatter);
    }

    /// <summary>Also scatter along the stroke direction (default: only perpendicular to it).</summary>
    public bool BothAxes { get; set; }

    /// <summary>Dabs per point, 1..16.</summary>
    public int Count
    {
        get;
        set => field = Math.Clamp(value, 1, MaxCount);
    } = 1;

    /// <summary>0..1: the count is reduced at random by up to this fraction (never below 1).</summary>
    public float CountJitter
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    }

    /// <summary>Scales Scatter per dab (control source, minimum, jitter = random magnitude).</summary>
    public DynamicValue Control { get; private set; } = new();

    public override Scattering Clone()
    {
        Scattering copy = base.Clone();
        copy.Control = Control.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        float amount = Scatter * Control.Evaluate(in context, AmountChannel);
        if (amount > 0f)
        {
            float reach = amount * dab.Diameter;
            float perpendicular = reach * context.RandSigned(PerpChannel);
            float along = BothAxes ? reach * context.RandSigned(AlongChannel) : 0f;

            float sin = MathF.Sin(context.Direction);
            float cos = MathF.Cos(context.Direction);
            dab.Position += new Vector2(-sin * perpendicular + cos * along, cos * perpendicular + sin * along);
        }

        if (Count > 1)
        {
            int n = Count;
            if (CountJitter > 0f) n = Math.Max(1, (int)MathF.Round(n * (1f - CountJitter * context.Rand(CountChannel))));
            dab.Count = n;
        }
    }
}
