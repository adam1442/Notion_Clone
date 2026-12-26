// A gen0 storm, LOH arrays, and a known number of forced blocking gen2 collections.
const int Forced = 5, LohArrays = 200, LohBytes = 100_000, SmallObjects = 2_000_000;
return Fixture.Run("GcPressure", args, new { forcedGen2 = Forced, lohArrays = LohArrays, lohArrayBytes = LohBytes, smallObjects = SmallObjects, minGen2 = Forced }, () =>
{
    var gen2Before = GC.CollectionCount(2);
    object? sink = null;
    for (var i = 0; i < SmallObjects; i++) sink = new byte[32];
    for (var i = 0; i < LohArrays; i++) sink = new byte[LohBytes];
    for (var i = 0; i < Forced; i++) GC.Collect(2, GCCollectionMode.Forced, blocking: true);
    GC.KeepAlive(sink);
    // The runtime's own total: the second, independent way to get the pause time.
    return new { gen0 = GC.CollectionCount(0), gen2 = GC.CollectionCount(2) - gen2Before, totalPauseMs = GC.GetTotalPauseDuration().TotalMilliseconds };
});
