import { APP_XAML, MAIN_WINDOW_XAML, STYLES_XAML } from '../../tests/fixtures/xamlSamples';
import { WPF_SAMPLE_FILES } from '../../tests/fixtures/wpfSample';
import { writeText } from '@/platform/fsUtils';
import { dirname, join } from '@/platform/path';
import type { FileSystemService } from '@/platform/types';
import { SAMPLE_ROOT } from './constants';

export { SAMPLE_ROOT };

/** `<ZWNJ>` marks a U+200C (نیم‌فاصله) so the source stays readable; it is replaced when seeding. */
const FILES: Record<string, string> = {
  'SampleSolution.sln': String.raw`
Microsoft Visual Studio Solution File, Format Version 12.00
# Visual Studio Version 17
VisualStudioVersion = 17.0.31903.59
MinimumVisualStudioVersion = 10.0.40219.1
Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "App", "src\App\App.csproj", "{11111111-1111-1111-1111-111111111111}"
EndProject
Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "Lib", "src\Lib\Lib.csproj", "{22222222-2222-2222-2222-222222222222}"
EndProject
Project("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}") = "Legacy", "src\Legacy\Legacy.csproj", "{33333333-3333-3333-3333-333333333333}"
EndProject
Global
	GlobalSection(SolutionConfigurationPlatforms) = preSolution
		Debug|Any CPU = Debug|Any CPU
		Release|Any CPU = Release|Any CPU
	EndGlobalSection
EndGlobal
`,
  'SampleSolution.slnx': String.raw`<Solution>
  <Folder Name="/src/">
    <Project Path="src/App/App.csproj" />
    <Project Path="src/Lib/Lib.csproj" />
    <Project Path="src/Legacy/Legacy.csproj" />
    <Project Path="src/WpfDemo/WpfDemo.csproj" />
  </Folder>
</Solution>
`,
  'src/App/App.csproj': String.raw`<Project Sdk="Microsoft.NET.Sdk">

  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net11.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <LangVersion>latest</LangVersion>
  </PropertyGroup>

  <ItemGroup>
    <ProjectReference Include="..\Lib\Lib.csproj" />
  </ItemGroup>

</Project>
`,
  'src/App/Program.cs': String.raw`using SampleApp.Services;
using SampleLib.Text;

// محاسبه‌ی مجموع
int[] اعداد = [1, 2, 3, 4, 5];
int مجموع = اعداد.Sum();

var پیام = "سلام دنیا";
Console.WriteLine($"{پیام}! مجموع: {مجموع} (نسخه 11)");

var greeter = new GreetingService("Kekenik");
Console.WriteLine(await greeter.GreetAsync("Ali", CancellationToken.None));
Console.WriteLine(PersianText.NormalizeDigits("سال 2026 و 1405"));

// TODO: read the numbers from the command line (خواندن اعداد از ورودی)
// FIXME: handle an empty array before calling Sum()
`,
  'src/App/Services/GreetingService.cs': String.raw`namespace SampleApp.Services;

/// <summary>
/// Builds greetings. این سرویس پیام خوش‌آمدگویی می‌سازد.
/// </summary>
public sealed class GreetingService(string appName)
{
    private readonly string _appName = appName;

    /// <summary>Creates a greeting for <paramref name="user"/>.</summary>
    /// <param name="user">User name, e.g. "Ali" or "علی".</param>
    /// <param name="ct">Cancellation token.</param>
    public async Task<string> GreetAsync(string user, CancellationToken ct)
    {
        await Task.Delay(10, ct).ConfigureAwait(false);
        return $"Hello {user}, welcome to {_appName}! سلام {user}، به {_appName} خوش آمدید.";
    }
}
`,
  'src/App/Models/Shapes.cs': String.raw`namespace SampleApp.Models;

public abstract class Shape(string name)
{
    public string Name { get; } = name;
    protected double Scale = 1.0;
    private int _secret;

    public abstract double Area();
    public virtual string Describe() => $"{Name}: {Area():F2}";
}

public sealed class Circle(double radius) : Shape("circle")
{
    public double Radius { get; } = radius;

    public override double Area() => Math.PI * Radius * Radius;
}
`,
  'src/App/Models/Person.cs': String.raw`namespace SampleApp.Models;

public record Person(string Name, int Age)
{
    public string Display => $"{Name} ({Age})";
}

public record struct Point(double X, double Y);

public enum Role { Guest, User, Admin }

public interface IEntity<TKey> where TKey : notnull
{
    TKey Id { get; }
}
`,
  'src/App/Samples/سلام<ZWNJ>دنیا.cs': String.raw`namespace SampleApp.Samples;

// نمونه‌ی کلاس با شناسه‌های فارسی
public class مشتری
{
    public string نام { get; set; } = "علی";
    public int سن { get; set; } = 30;

    // محاسبه‌ی مجموع
    public int مجموع(params int[] اعداد) => اعداد.Sum();

    public override string ToString() => $"{نام} - {سن} ساله - ID: 42";
}
`,
  'src/Lib/Lib.csproj': String.raw`<Project Sdk="Microsoft.NET.Sdk">

  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
  </PropertyGroup>

</Project>
`,
  'src/Lib/Collections/Repository.cs': String.raw`namespace SampleLib.Collections;

public class Repository<T, TKey> where T : class where TKey : notnull
{
    private readonly Dictionary<TKey, T> _items = new();

    public void Add(TKey key, T item) => _items[key] = item;

    public IEnumerable<T> Where(Func<T, bool> predicate) =>
        _items.Values.Where(predicate).OrderBy(x => x!.ToString());

    public async IAsyncEnumerable<T> StreamAsync()
    {
        foreach (var item in _items.Values)
        {
            await Task.Yield();
            yield return item;
        }
    }
}
`,
  'src/Lib/Text/PersianText.cs': String.raw`namespace SampleLib.Text;

public static class PersianText
{
    private const char Zwnj = '\u200C';

    /// <summary>Converts Latin digits to Persian digits. مثال: 2026 → ۲۰۲۶</summary>
    public static string NormalizeDigits(string s) =>
        string.Concat(s.Select(c => c is >= '0' and <= '9' ? (char)('۰' + (c - '0')) : c));

    public static string JoinWithZwnj(string a, string b) => a + Zwnj + b; // می‌خواهم
}
`,
  'src/Legacy/Legacy.csproj': String.raw`<?xml version="1.0" encoding="utf-8"?>
<Project ToolsVersion="15.0" xmlns="http://schemas.microsoft.com/developer/msbuild/2003">
  <PropertyGroup>
    <Configuration Condition=" '$(Configuration)' == '' ">Debug</Configuration>
    <OutputType>Library</OutputType>
    <RootNamespace>Legacy</RootNamespace>
    <AssemblyName>Legacy</AssemblyName>
    <TargetFrameworkVersion>v4.8</TargetFrameworkVersion>
  </PropertyGroup>
  <ItemGroup>
    <Reference Include="System" />
    <Reference Include="System.Core" />
  </ItemGroup>
  <ItemGroup>
    <Compile Include="Class1.cs" />
  </ItemGroup>
  <Import Project="$(MSBuildToolsPath)\Microsoft.CSharp.targets" />
</Project>
`,
  'src/Legacy/Class1.cs': String.raw`namespace Legacy
{
    public class Class1
    {
        public string Name { get; set; }
    }
}
`,
  'appsettings.json': String.raw`{
  "Logging": { "LogLevel": { "Default": "Information" } },
  "Greeting": "سلام دنیا",
  "Version": 11
}
`,
  '.editorconfig': String.raw`root = true

[*.cs]
indent_style = space
indent_size = 4
end_of_line = lf
charset = utf-8
dotnet_sort_system_directives_first = true
csharp_style_namespace_declarations = file_scoped:suggestion
`,
  '.gitignore': String.raw`bin/
obj/
.vs/
*.user
`,
  'src/App/App.xaml': APP_XAML,
  'src/App/Views/MainWindow.xaml': MAIN_WINDOW_XAML,
  'src/App/Resources/Styles.xaml': STYLES_XAML,
  ...WPF_SAMPLE_FILES,
  'README.md': String.raw`# SampleSolution

Demo workspace for **Kekenik Code**. این یک فضای کاری نمونه است.

- .NET 11 console app (App), .NET 8 class library (Lib), a legacy .NET Framework project.
- متن فارسی با نیم‌فاصله: می‌خواهم، خانه‌ها، نرم‌افزار 2026.
`,
};

/** Seeds the (in-memory) filesystem with the permanent test fixture used by all agents. */
export async function seedSampleWorkspace(fs: FileSystemService): Promise<void> {
  await fs.mkdir(SAMPLE_ROOT, true);
  for (const [rel, content] of Object.entries(FILES)) {
    const path = join(SAMPLE_ROOT, rel.replaceAll('<ZWNJ>', '\u200c'));
    await fs.mkdir(dirname(path), true);
    await writeText(fs, path, content.replaceAll('<ZWNJ>', '\u200c').replace(/^\n/, ''));
  }
}
