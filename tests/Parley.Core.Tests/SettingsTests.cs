using System.Text.Json.Nodes;
using Parley.Core;
using Xunit;

public sealed class SettingsTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("parley-").FullName;
    private readonly ClaudeSettings settings;

    public SettingsTests() => settings = new ClaudeSettings(root);

    public void Dispose() => Directory.Delete(root, true);

    private string UserFile => Path.Combine(root, "settings.json");

    [Fact]
    public void AddsAndRemovesRulesAndKeepsEverythingElse()
    {
        File.WriteAllText(UserFile, "{\r\n  \"big\": 1.50,\r\n  \"name\": \"é <a>\",\r\n  \"permissions\": {\r\n    \"allow\": [\r\n      \"Read\"\r\n    ]\r\n  }\r\n}");
        var before = File.ReadAllText(UserFile);
        settings.AddRule(root, "userSettings", "allow", "Bash(npm test *)");
        settings.AddRule(root, "userSettings", "allow", "Bash(npm test *)");
        Assert.Equal(2, JsonNode.Parse(File.ReadAllText(UserFile))!["permissions"]!["allow"]!.AsArray().Count);
        settings.RemoveRule(root, "userSettings", "allow", "Bash(npm test *)");
        Assert.Equal(before, File.ReadAllText(UserFile));
        Assert.Single(Directory.GetFiles(root));
    }

    [Theory]
    [InlineData("{ // note\n }")]
    [InlineData("{ broken")]
    [InlineData("[]")]
    [InlineData("{\"permissions\": 3}")]
    [InlineData("{\"permissions\": {\"deny\": \"x\"}}")]
    [InlineData("{\"a\": 1, \"a\": 2}")]
    public void NeverOverwritesAFileItCannotRead(string text)
    {
        File.WriteAllText(UserFile, text);
        Assert.Throws<IOException>(() => settings.AddRule(root, "userSettings", "deny", "WebFetch"));
        Assert.Equal(text, File.ReadAllText(UserFile));
    }

    [Fact]
    public void NeverRewritesInvalidText()
    {
        var bytes = new byte[] { 0x7B, 0x22, 0x61, 0x22, 0x3A, 0x22, 0xE9, 0x22, 0x7D };
        File.WriteAllBytes(UserFile, bytes);
        Assert.Throws<IOException>(() => settings.SetAutoMemory(true));
        Assert.Equal(bytes, File.ReadAllBytes(UserFile));
    }

    [Fact]
    public void SavesInOrderAndAnswersEachRequest()
    {
        var replies = new System.Collections.Concurrent.ConcurrentQueue<string>();
        var chat = new ChatController(replies.Enqueue, () => null, new SessionStore(root), settings) { Folder = root };
        for (var i = 1; i <= 40; i++) Send(chat, $"{{\"kind\":\"setSkill\",\"request\":{i},\"name\":\"deploy\",\"value\":\"{(i % 2 == 0 ? "off" : "on")}\"}}");
        Send(chat, "{\"kind\":\"addRule\",\"request\":41,\"source\":\"userSettings\",\"behavior\":\"allow\",\"rule\":\"not a rule\"}");
        Assert.True(SpinWait.SpinUntil(() => replies.Count == 41, 20000));
        var answers = replies.Select(r => JsonNode.Parse(r)!).ToList();
        Assert.Equal(Enumerable.Range(1, 41), answers.Select(a => (int)a["request"]!));
        Assert.All(answers.Take(40), a => Assert.Null(a["error"]));
        Assert.NotNull(answers[40]["error"]);
        Assert.Equal("off", (string?)JsonNode.Parse(File.ReadAllText(Path.Combine(root, ".claude", "settings.local.json")))!["skillOverrides"]!["deploy"]);
    }

    private static void Send(ChatController chat, string json)
    {
        using var command = System.Text.Json.JsonDocument.Parse(json);
        Assert.True(chat.Handle(command.RootElement));
    }

    [Fact]
    public void WritesSkillsToTheLocalFileAndMemoryToTheUserFile()
    {
        settings.SetSkill(root, "deploy", "off");
        settings.SetAutoMemory(false);
        Assert.Equal("off", (string?)JsonNode.Parse(File.ReadAllText(Path.Combine(root, ".claude", "settings.local.json")))!["skillOverrides"]!["deploy"]);
        Assert.False((bool)JsonNode.Parse(File.ReadAllText(UserFile))!["autoMemoryEnabled"]!);
    }

    [Theory]
    [InlineData("userSettings", "allow", "not a rule")]
    [InlineData("userSettings", "allow", "")]
    [InlineData("userSettings", "maybe", "Read")]
    [InlineData("policySettings", "allow", "Read")]
    public void RejectsBadRules(string source, string behavior, string rule)
    {
        Assert.Throws<ArgumentException>(() => settings.AddRule(root, source, behavior, rule));
        Assert.False(File.Exists(UserFile));
    }

    [Fact]
    public void McpDefinitionsKeepSecretsOutOfTheCommandLine()
    {
        Assert.Equal("{\"type\":\"stdio\",\"command\":\"node\",\"args\":[\"C:\\\\My Tools\\\\a.js\",\"--x\"],\"env\":{\"KEY\":\"a=b\"}}", McpServers.Definition("stdio", "node \"C:\\My Tools\\a.js\" --x", "KEY=a=b\n"));
        Assert.Equal("{\"type\":\"http\",\"url\":\"https://a.example/mcp\",\"headers\":{\"Authorization\":\"Bearer x:y\"}}", McpServers.Definition("http", "https://a.example/mcp", "Authorization: Bearer x:y"));
        Assert.Equal("mcp add-json --scope user demo -", McpServers.AddArguments("demo", "user"));
        Assert.Throws<ArgumentException>(() => McpServers.AddArguments("a & b", "user"));
        Assert.Throws<ArgumentException>(() => McpServers.RemoveArguments("a\" & b", "user"));
        Assert.Throws<ArgumentException>(() => McpServers.Definition("http", "file:///c:/x", ""));
        Assert.Throws<ArgumentException>(() => McpServers.Definition("stdio", "node \"a", ""));
    }
}
