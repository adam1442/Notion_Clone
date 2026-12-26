using XamlPreviewHost.Util;
using Xunit;

namespace XamlPreviewHost.Tests;

public class TempPngsTests
{
    [Fact]
    public void KeepsThreeAndDeletesEverythingAtTheEnd()
    {
        string dir = Directory.CreateTempSubdirectory("kk-png-").FullName;
        var temps = new TempPngs();
        for (int i = 0; i < 5; i++)
        {
            string f = Path.Combine(dir, "xaml-preview-" + i + ".png");
            File.WriteAllText(f, "x");
            temps.Add(f);
        }
        Assert.Equal(3, Directory.GetFiles(dir).Length);
        temps.DeleteAll();
        Assert.Empty(Directory.GetFiles(dir));
        Directory.Delete(dir);
    }
}
