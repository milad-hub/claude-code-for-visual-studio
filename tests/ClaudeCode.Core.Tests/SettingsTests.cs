using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class SettingsTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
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

    private static JsonObject Json(string text) => (JsonObject)JsonNode.Parse(text)!;

    [Fact]
    public void AddsEditsAndRemovesHooks()
    {
        const string start = "{\n  \"hooks\": {\n    \"PostToolUse\": [\n      {\n        \"matcher\": \"Edit\",\n        \"hooks\": [\n          {\n            \"type\": \"command\",\n            \"command\": \"a\"\n          }\n        ]\n      }\n    ]\n  }\n}\n";
        File.WriteAllText(UserFile, start);
        var hook = Json("{\"type\":\"command\",\"command\":\"b\",\"shell\":\"bash\",\"timeout\":5}");
        settings.SaveHook(root, "userSettings", "PostToolUse", "Edit", hook);
        var group = JsonNode.Parse(File.ReadAllText(UserFile))!["hooks"]!["PostToolUse"]!.AsArray().Single()!;
        Assert.Equal(2, group["hooks"]!.AsArray().Count);
        var edited = Json("{\"type\":\"command\",\"command\":\"c\",\"shell\":\"bash\"}");
        settings.SaveHook(root, "userSettings", "PostToolUse", "Edit", edited, "Edit", hook);
        Assert.Equal("c", (string?)JsonNode.Parse(File.ReadAllText(UserFile))!["hooks"]!["PostToolUse"]![0]!["hooks"]![1]!["command"]);
        settings.SaveHook(root, "userSettings", "PostToolUse", "", edited, "Edit", edited);
        var groups = JsonNode.Parse(File.ReadAllText(UserFile))!["hooks"]!["PostToolUse"]!.AsArray();
        Assert.Equal(2, groups.Count);
        Assert.Null(groups[1]!["matcher"]);
        settings.RemoveHook(root, "userSettings", "PostToolUse", "", edited);
        Assert.Equal(start, File.ReadAllText(UserFile));
        Assert.Throws<IOException>(() => settings.RemoveHook(root, "userSettings", "PostToolUse", "Edit", hook));
        Assert.Equal(start, File.ReadAllText(UserFile));
    }

    [Theory]
    [InlineData("PostToolUse", "{\"type\":\"command\"}")]
    [InlineData("PostToolUse", "{\"type\":\"command\",\"command\":\" \"}")]
    [InlineData("PostToolUse", "{\"type\":\"http\",\"url\":\"file:///c:/x\"}")]
    [InlineData("PostToolUse", "{\"type\":\"other\",\"command\":\"a\"}")]
    [InlineData("PostToolUse", "{\"type\":\"command\",\"command\":\"a\",\"timeout\":-1}")]
    [InlineData("bad event", "{\"type\":\"command\",\"command\":\"a\"}")]
    public void RejectsBadHooks(string hookEvent, string hook)
    {
        Assert.Throws<ArgumentException>(() => settings.SaveHook(root, "userSettings", hookEvent, "", Json(hook)));
        Assert.False(File.Exists(UserFile));
    }

    [Fact]
    public void WritesOutputStylesOnceAndQuotesThem()
    {
        var folder = Path.Combine(root, "output-styles");
        OutputStyles.Create(folder, "Say: \"hi\" é", "a: b # c", "Line 1\r\n---\r\nLine 3\n", true);
        var file = Assert.Single(Directory.GetFiles(folder));
        Assert.Equal("---\nname: \"Say: \\\"hi\\\" é\"\ndescription: \"a: b # c\"\nkeep-coding-instructions: true\n---\n\nLine 1\n---\nLine 3\n", File.ReadAllText(file));
        Assert.Throws<IOException>(() => OutputStyles.Create(folder, "say hi É", "", "x", false));
        foreach (var name in new[] { "", "Concise", "../..", "a\nb" })
            Assert.Throws<ArgumentException>(() => OutputStyles.Create(folder, name, "", "x", false));
        Assert.Single(Directory.GetFiles(folder));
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

    [Fact]
    public void McpMistakesAreNamedWithTheirReason()
    {
        var folder = Directory.CreateTempSubdirectory("claude-mcp-").FullName;
        try
        {
            var account = Path.Combine(folder, "account.json");
            File.WriteAllText(Path.Combine(folder, ".mcp.json"), """{"mcpServers":{"good":{"command":"node"},"web":{"type":"http","url":"https://a.b"},"notype":{"url":"https://a.b"},"odd":{"type":"httpp","url":"https://a.b"},"empty":{},"text":"x"}}""");
            File.WriteAllText(account, new JsonObject { ["mcpServers"] = new JsonObject { ["mine"] = new JsonObject { ["url"] = "https://a.b" } }, ["projects"] = new JsonObject { [folder.Replace('\\', '/')] = new JsonObject { ["mcpServers"] = new JsonObject { ["here"] = new JsonObject { ["type"] = "stdio" } } }, ["C:/other"] = new JsonObject { ["mcpServers"] = new JsonObject { ["elsewhere"] = new JsonObject() } } } }.ToJsonString());
            var found = McpServers.Problems(folder, account).Select(p => $"{p!["scope"]} {p["name"]}: {p["text"]}").ToList();
            Assert.Equal(new[]
            {
                "project notype: It has an address but no \"type\". Add \"type\": \"http\".",
                "project odd: The type \"httpp\" is unknown. Use stdio, http, sse or ws.",
                "project empty: It has no \"command\" and no \"url\".",
                "project text: It is not written as an object.",
                "user mine: It has an address but no \"type\". Add \"type\": \"http\".",
                "local here: It has no \"command\".",
            }, found);
            File.WriteAllText(Path.Combine(folder, ".mcp.json"), "{\n  \"mcpServers\": {,\n");
            var broken = McpServers.Problems(folder, Path.Combine(folder, "missing.json")).Single()!;
            Assert.Equal((null, "The file .mcp.json is not valid JSON (line 2), so none of its servers load."), ((string?)broken["name"], (string?)broken["text"]));
        }
        finally
        {
            Directory.Delete(folder, true);
        }
    }
}
