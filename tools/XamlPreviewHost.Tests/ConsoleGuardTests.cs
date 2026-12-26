using XamlPreviewHost.Util;
using Xunit;

namespace XamlPreviewHost.Tests;

public class ConsoleGuardTests
{
    [Fact]
    public void BoundedWriterStopsAtTheLimit()
    {
        var sink = new StringWriter();
        var w = new BoundedTextWriter(sink, 5);
        w.Write("abc");
        w.Write('d');
        w.WriteLine("efgh");
        w.Write("more");
        Assert.Equal("abcde", sink.ToString());
    }

    [Fact]
    public void ApplyTakesConsoleOutAndInAwayFromProjectCode()
    {
        TextWriter oldOut = Console.Out, oldError = Console.Error;
        TextReader oldIn = Console.In;
        var err = new StringWriter();
        try
        {
            Console.SetError(err);
            ConsoleGuard.Apply();
            Console.WriteLine("from project code");
            Assert.Null(Console.ReadLine());
            Assert.Contains("from project code", err.ToString());
        }
        finally
        {
            Console.SetOut(oldOut);
            Console.SetError(oldError);
            Console.SetIn(oldIn);
        }
    }
}
