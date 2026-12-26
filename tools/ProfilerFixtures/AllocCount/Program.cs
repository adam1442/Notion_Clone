// --churn N: N more short-lived LeakItem (mixed with random-sized arrays), for the sampled allocation estimate.
// Allocates and KEEPS exactly 10 000 LeakItem, one byte[64] each, and 1 000 distinct strings; then idles (--hold) for snapshots.
// Heap snapshot options: --grow N (print STEP, wait for a line, then keep N more LeakItem), --garbage N (N unreachable
// DeadItem, not collected), --bulk N (keep a chain of N small Node objects), --steps K (repeat the --grow step K times).
var churn = Fixture.Number(args, "--churn", 0);
var grow = Fixture.Number(args, "--grow", 0);
var garbage = Fixture.Number(args, "--garbage", 0);
var bulk = Fixture.Number(args, "--bulk", 0);
var steps = Fixture.Number(args, "--steps", 1);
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
    Keep.PerThread = new ThreadHeld();
    for (var i = 0; i < bulk; i++) Keep.Chain = new Node(Keep.Chain);
    for (var step = 0; grow > 0 && step < steps; step++)
    {
        Console.WriteLine("STEP");
        Console.Out.Flush();
        Console.ReadLine();
        for (var i = 0; i < grow; i++) Keep.Items.Add(new LeakItem(10_000 + step * grow + i));
    }
    Keep.MakeGarbage(garbage);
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
    public static Node? Chain;
    [ThreadStatic] public static ThreadHeld? PerThread;

    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    public static void MakeGarbage(int n)
    {
        for (var i = 0; i < n; i++) GC.KeepAlive(new DeadItem());
    }
}

internal sealed class Node(Node? next)
{
    public Node? Next { get; } = next;
}

internal sealed class DeadItem
{
    public long A;
}

internal sealed class ThreadHeld
{
    public int Marker = -7;
}
