// Console variant of the classic leak: subscribers of a static event that never unsubscribe stay alive forever.
return Fixture.Run("StaticEventLeak", args, new { leakedSubscribers = 500, leakedType = "Subscriber", root = "static event Publisher.Changed", suspected = true }, () =>
{
    Leak.Create(500);
    GC.Collect();
    GC.WaitForPendingFinalizers();
    GC.Collect();
    return new { alive = Publisher.Count };
});

internal static class Publisher
{
    public static event EventHandler? Changed;
    public static int Count => Changed?.GetInvocationList().Length ?? 0;
}

internal sealed class Subscriber
{
    private readonly byte[] _payload = new byte[256];
    public Subscriber() => Publisher.Changed += OnChanged;
    private void OnChanged(object? sender, EventArgs e) => _payload[0]++;
}

internal static class Leak
{
    public static void Create(int n)
    {
        for (var i = 0; i < n; i++) _ = new Subscriber();
    }
}
