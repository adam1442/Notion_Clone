using XamlPreviewHost.Rendering;
using Xunit;

namespace XamlPreviewHost.Tests;

public class ViewOverridesTests
{
    [Theory]
    [InlineData("rtl", "rtl")]
    [InlineData(" LTR ", "ltr")]
    [InlineData("auto", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Flow(string? v, string? expected) => Assert.Equal(expected, ViewOverrides.Flow(v));

    [Theory]
    [InlineData("fa-IR", "fa-IR")]
    [InlineData(" en-US ", "en-US")]
    [InlineData("zh-Hans-CN", "zh-Hans-CN")]
    [InlineData("fa_IR", null)]
    [InlineData("<script>", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void Language(string? v, string? expected) => Assert.Equal(expected, ViewOverrides.Language(v));

    [Theory]
    [InlineData("light", "Light")]
    [InlineData("DARK", "Dark")]
    [InlineData("system", null)]
    [InlineData(null, null)]
    public void Theme(string? v, string? expected) => Assert.Equal(expected, ViewOverrides.Theme(v));

    [Fact]
    public void ForcedThemeIsAcceptedByThemeModes() => Assert.Equal("Fluent.Dark.xaml", ThemeModes.FluentUri(ViewOverrides.Theme("dark")!)?.Split('/').Last());
}
