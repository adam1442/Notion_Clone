using System.Runtime.CompilerServices;

// Exactly 300 exceptions of 3 types, all thrown from Thrower.Throw.
return Fixture.Run("Exceptions", args, new { total = 300, types = 3, invalidOperation = 150, argument = 100, format = 50, method = "Thrower.Throw" }, () =>
{
    var caught = 0;
    for (var i = 0; i < 300; i++)
    {
        try { Thrower.Throw(i); }
        catch (Exception e) when (e is InvalidOperationException or ArgumentException or FormatException) { caught++; }
    }
    return new { caught };
});

internal static class Thrower
{
    [MethodImpl(MethodImplOptions.NoInlining)]
    public static void Throw(int i)
    {
        if (i < 150) throw new InvalidOperationException("fixture");
        if (i < 250) throw new ArgumentException("fixture");
        throw new FormatException("fixture");
    }
}
