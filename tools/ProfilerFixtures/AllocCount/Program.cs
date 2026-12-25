// --churn N: N more short-lived LeakItem (mixed with random-sized arrays), for the sampled allocation estimate.
// Allocates and KEEPS exactly 10 000 LeakItem, one byte[64] each, and 1 000 distinct strings; then idles (--hold) for snapshots.
var churn = Fixture.Number(args, "--churn", 0);
return Fixture.Run("AllocCount", args, new { leakItems = 10_000, payloadBytesEach = 64, strings = 1_000, stringLength = 100, retained = true }, () =>
{
    for (var i = 0; i < 10_000; i++) Keep.Items.Add(new LeakItem(i));
    for (var i = 0; i < 1_000; i++) Keep.Texts.Add(i.ToString("D100"));
    var random = new Random(1);
    object? sink = null;
    for (var i = 0; i < churn; i++)
    {
        sink = new LeakItem(i);
        sink = new byte[random.Next(0, 128)]; // breaks the regular pattern that could bias the sampler
    }
    GC.KeepAlive(sink);
    return new { items = Keep.Items.Count, strings = Keep.Texts.Count };
});

internal sealed class LeakItem(int id)
{
    public int Id { get; } = id;
    public byte[] Payload { get; } = new byte[64];
}

internal static class Keep
{
    public static readonly List<LeakItem> Items = new(10_000);
    public static readonly List<string> Texts = new(1_000);
}
