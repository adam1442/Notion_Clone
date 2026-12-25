// Allocates and KEEPS exactly 10 000 LeakItem, one byte[64] each, and 1 000 distinct strings; then idles (--hold) for snapshots.
return Fixture.Run("AllocCount", args, new { leakItems = 10_000, payloadBytesEach = 64, strings = 1_000, stringLength = 100, retained = true }, () =>
{
    for (var i = 0; i < 10_000; i++) Keep.Items.Add(new LeakItem(i));
    for (var i = 0; i < 1_000; i++) Keep.Texts.Add(i.ToString("D100"));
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
