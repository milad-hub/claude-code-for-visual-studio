using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class PluginTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly PluginCatalog catalog;

    public PluginTests()
    {
        var command = Path.Combine(root, "claude.cmd");
        File.WriteAllText(command, "@echo off\r\nif \"%2\"==\"marketplace\" (echo [{\"name\":\"team\",\"repo\":\"a/b\",\"secret\":1}]) & exit /b\r\nif \"%2\"==\"configure\" (type options.json) & exit /b\r\nif \"%4\"==\"--available\" (type available.json) & exit /b\r\necho [{\"id\":\"one@team\",\"enabled\":true,\"path\":\"hidden\"}]\r\n");
        catalog = new PluginCatalog(() => command);
    }

    public void Dispose() => Directory.Delete(root, true);

    private string Folder(string name, params string[] plugins)
    {
        var folder = Directory.CreateDirectory(Path.Combine(root, name)).FullName;
        File.WriteAllText(Path.Combine(folder, "available.json"), new JsonObject { ["available"] = new JsonArray(plugins.Select((p, i) => (JsonNode?)new JsonObject { ["pluginId"] = p + "@team", ["name"] = p, ["description"] = "Helps", ["installCount"] = i }).ToArray()) }.ToJsonString());
        return folder;
    }

    private string[] Search(string folder, string query) => JsonNode.Parse(catalog.Search(folder, query))!["items"]!.AsArray().Select(i => (string)i!["name"]!).ToArray();

    [Fact]
    public void EachFolderHasItsOwnPlugins()
    {
        string first = Folder("first", "tea"), second = Folder("second", "milk");
        Assert.Equal(["tea"], Search(first, "helps"));
        Assert.Equal(["milk"], Search(second, "helps"));
    }

    [Fact]
    public void TheSearchFindsWordsAndPutsNamesFirst()
    {
        var folder = Folder("shop", "tea", "coffee", "help");
        Assert.Equal(["help", "coffee", "tea"], Search(folder, "help"));
        Assert.Equal(["coffee"], Search(folder, "helps cof"));
        Assert.Empty(Search(folder, "water"));
    }

    [Fact]
    public void AChangedMarketplaceIsReadAgain()
    {
        var folder = Folder("shop", "tea");
        Assert.Equal(["tea"], Search(folder, ""));
        Folder("shop", "milk");
        Assert.Equal(["tea"], Search(folder, ""));
        catalog.Change(folder, "refreshMarket", "team", "");
        Assert.Equal(["milk"], Search(folder, ""));
    }

    [Fact]
    public void TheListShowsOnlyKnownFields()
    {
        var list = JsonNode.Parse(catalog.List(Folder("shop")))!;
        Assert.Equal("""[{"id":"one@team","enabled":true}]""", list["items"]!.ToJsonString());
        Assert.Equal("""[{"name":"team","repo":"a/b"}]""", list["markets"]!.ToJsonString());
    }

    [Fact]
    public void SecretOptionsAreNotShown()
    {
        var folder = Folder("shop");
        File.WriteAllText(Path.Combine(folder, "options.json"), """{"displayName":"One","schema":{"token":{"sensitive":true},"city":{}},"inputs":{"token":"hunter2","city":"Rome"}}""");
        var options = catalog.Options(folder, "one@team");
        Assert.DoesNotContain("hunter2", options);
        Assert.Contains("Rome", options);
    }
}
