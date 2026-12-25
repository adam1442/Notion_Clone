using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using ProfilerHost.Core.Protocol;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>
/// golden/*.json are read by these tests AND by tests/profiler/protocolGolden.test.ts, so the C# and TypeScript sides
/// of the protocol cannot drift apart. File name: &lt;type&gt;.&lt;request|response|event&gt;.json.
/// </summary>
public class GoldenTests
{
    private static readonly string Dir = Path.Combine(AppContext.BaseDirectory, "golden");
    private static readonly JsonSerializerOptions Strict = new(Json.Options) { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };

    private static readonly Dictionary<string, Type?> Params = new()
    {
        ["hello"] = typeof(HelloParams), ["env.check"] = typeof(EnvCheckParams), ["listProcesses"] = null,
        ["host.log"] = typeof(HostLogParams), ["cancel"] = typeof(CancelParams), ["shutdown"] = null,
    };

    private static readonly Dictionary<string, Type> Results = new()
    {
        ["hello"] = typeof(HelloResult), ["env.check"] = typeof(EnvCheckResult), ["listProcesses"] = typeof(ListProcessesResult),
        ["host.log"] = typeof(HostLogResult), ["cancel"] = typeof(CancelResult), ["shutdown"] = typeof(EmptyResult),
    };

    private static JsonObject Load(string name) => JsonNode.Parse(File.ReadAllText(Path.Combine(Dir, name)))!.AsObject();

    private static void RoundTrips(JsonNode node, Type type)
    {
        var value = node.Deserialize(type, Strict);
        var again = JsonSerializer.SerializeToNode(value, type, Json.Options);
        Assert.True(JsonNode.DeepEquals(node, again), $"{type.Name}: expected {node.ToJsonString()} got {again?.ToJsonString()}");
    }

    [Theory]
    [InlineData("hello")]
    [InlineData("env.check")]
    [InlineData("listProcesses")]
    [InlineData("host.log")]
    [InlineData("cancel")]
    [InlineData("shutdown")]
    public void Request_and_response_match_the_DTOs(string type)
    {
        var request = Load(type + ".request.json");
        Assert.Equal(type, request["type"]!.GetValue<string>());
        if (Params[type] is { } parameters) RoundTrips(request["params"]!, parameters);
        var response = Load(type + ".response.json");
        Assert.True(response["ok"]!.GetValue<bool>());
        RoundTrips(response["result"]!, Results[type]);
    }

    [Fact]
    public void Error_catalogue_matches()
    {
        var golden = Load("errors.json").ToDictionary(p => p.Key, p => p.Value!.GetValue<string>());
        Assert.Equal(golden.OrderBy(p => p.Key), ErrorCatalog.Hints.OrderBy(p => p.Key));
        var error = Load("error.response.json")["error"]!;
        RoundTrips(error, typeof(ErrorInfo));
    }

    [Fact]
    public void Capabilities_match()
    {
        var golden = Load("hello.response.json")["result"]!["capabilities"]!.AsArray().Select(n => n!.GetValue<string>());
        Assert.Equal(ProtocolInfo.Capabilities, golden);
    }
}
