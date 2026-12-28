using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public class ProtocolTests
{
    [Fact]
    public void ArgumentsResumeASessionWithItsOptions()
    {
        var id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        var args = ClaudeProtocol.Arguments(new StartOptions { ResumeId = id, Model = "claude-opus-5-5[1m]", Effort = "high", Mode = "plan" });
        Assert.Contains("--permission-prompt-tool stdio", args);
        Assert.EndsWith($"--resume {id} --model claude-opus-5-5[1m] --effort high --permission-mode plan", args);
    }

    [Fact]
    public void TaskRequestsNameTheTask()
    {
        Assert.Contains("\"subtype\":\"get_task_output\",\"task_id\":\"b12\"", ClaudeProtocol.TaskOutput("taskOutput-1", "b12"));
        Assert.Contains("\"subtype\":\"stop_task\",\"task_id\":\"b12\"", ClaudeProtocol.StopTask("stopTask-1", "b12"));
        Assert.Contains("\"subtype\":\"background_tasks\",\"tool_use_id\":\"t1\"", ClaudeProtocol.MoveToBackground("moveToBackground-1", "t1"));
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.StopTask("stopTask-1", ""));
    }

    [Fact]
    public void SuggestionsCanBeSwitchedOff()
    {
        Assert.Contains(" --prompt-suggestions", ClaudeProtocol.Arguments(new StartOptions { Suggestions = true }));
        Assert.DoesNotContain("suggestions", ClaudeProtocol.Arguments(new StartOptions()));
    }

    [Fact]
    public void ForksOnlyAResumedSession()
    {
        var id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        Assert.Contains("--fork-session", ClaudeProtocol.Arguments(new StartOptions { ResumeId = id, Fork = true }));
        Assert.DoesNotContain("--fork-session", ClaudeProtocol.Arguments(new StartOptions { ResumeId = id }));
        Assert.DoesNotContain("--fork-session", ClaudeProtocol.Arguments(new StartOptions { Fork = true }));
    }

    [Fact]
    public void PanelsAskOnlyForKnownDialogs()
    {
        Assert.Contains("\"subtype\":\"mcp_status\"", ClaudeProtocol.Panel("mcp_status-1", "mcp_status"));
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.Panel("x-1", "claude_authenticate"));
    }

    [Fact]
    public void McpToggleSendsServerAndState()
    {
        var message = ClaudeProtocol.McpToggle("mcpToggle-1", "Claude Docs", false);
        Assert.Contains("\"serverName\":\"Claude Docs\"", message);
        Assert.Contains("\"enabled\":false", message);
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.McpReconnect("x-1", ""));
    }

    [Theory]
    [InlineData("caveman@caveman", "user", true, "plugin enable --scope user caveman@caveman")]
    [InlineData("a.b@c-d", "project", false, "plugin disable --scope project a.b@c-d")]
    public void PluginChangesAreBuiltFromSafeParts(string id, string scope, bool on, string expected) =>
        Assert.Equal(expected, ClaudeCommand.SetPlugin(id, scope, on));

    [Theory]
    [InlineData("x & calc", "user")]
    [InlineData("--all", "user")]
    [InlineData("x@y", "global")]
    [InlineData("x\"y", "user")]
    public void PluginChangesRejectUnsafeParts(string id, string scope) =>
        Assert.Throws<ArgumentException>(() => ClaudeCommand.SetPlugin(id, scope, true));

    [Fact]
    public void RemoteArgumentsResumeInTheTerminalWithTheFlagLast()
    {
        const string id = "1b4e28ba-2fa1-11d2-883f-0016d3cca427";
        Assert.Equal($"--resume {id} --model haiku --effort low --permission-mode default --remote-control", ClaudeProtocol.RemoteArguments(new StartOptions { ResumeId = id, Model = "haiku", Effort = "low", Mode = "default" }));
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("x\" & calc", null)]
    [InlineData("1b4e28ba-2fa1-11d2-883f-0016d3cca427", "a;calc")]
    public void RemoteArgumentsRejectInjectedValues(string? id, string? model) =>
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.RemoteArguments(new StartOptions { ResumeId = id, Model = model }));

    [Fact]
    public void ArgumentsAddTheBrowserOnlyWhenAsked()
    {
        Assert.DoesNotContain("--chrome", ClaudeProtocol.Arguments(new StartOptions()));
        Assert.EndsWith(" --chrome", ClaudeProtocol.Arguments(new StartOptions { Browser = true }));
    }

    [Theory]
    [InlineData("opus & calc.exe")]
    [InlineData("--dangerously-skip-permissions")]
    [InlineData("a\"b")]
    [InlineData("")]
    public void ArgumentsRejectInjectedModelNames(string model) =>
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.Arguments(new StartOptions { Model = model }));

    [Fact]
    public void ArgumentsRejectOtherUnknownValues()
    {
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.Arguments(new StartOptions { ResumeId = "..\\x" }));
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.Arguments(new StartOptions { Effort = "huge" }));
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.Arguments(new StartOptions { Mode = "bypassPermissions" }));
    }

    [Fact]
    public void QueuedMessagesCanBeTakenBackOrSentNow()
    {
        const string id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        Assert.Contains("--replay-user-messages", ClaudeProtocol.Arguments(new StartOptions()));
        Assert.Contains("\"cancel_queued\":true", ClaudeProtocol.Interrupt("interrupt-1", true));
        Assert.Contains($"\"subtype\":\"cancel_async_message\",\"message_uuid\":\"{id}\"", ClaudeProtocol.CancelQueued("cancelQueued-1", id));
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.CancelQueued("cancelQueued-1", "x"));
        Assert.Contains("\"priority\":\"now\"", ClaudeProtocol.User("a", id: id, now: true));
        Assert.DoesNotContain("priority", ClaudeProtocol.User("a", id: id));
    }

    [Fact]
    public void UserMessagesStayOnOneLine()
    {
        var line = ClaudeProtocol.User("one\ntwo \"three\" ✓", new[] { new ImageAttachment("image/png", "AAAA") });
        Assert.DoesNotContain('\n', line);
        var content = JsonNode.Parse(line)!["message"]!["content"]!.AsArray();
        Assert.Equal("image/png", (string?)content[0]!["source"]!["media_type"]);
        Assert.Equal("one\ntwo \"three\" ✓", (string?)content[1]!["text"]);
        Assert.Equal("document", (string?)JsonNode.Parse(ClaudeProtocol.User("a", new[] { new ImageAttachment("application/pdf", "AAAA") }))!["message"]!["content"]![0]!["type"]);
    }

    [Fact]
    public void PastedTextGoesBeforeTheMessage()
    {
        var content = JsonNode.Parse(ClaudeProtocol.User("Explain it", before: new[] { "pasted", null, "open file" }))!["message"]!["content"]!.AsArray();
        Assert.Equal(new[] { "pasted", "open file", "Explain it" }, content.Select(part => (string?)part!["text"]));
    }

    [Fact]
    public void AnswersCarryTheRequestId()
    {
        var input = JsonNode.Parse("{\"file_path\":\"a.cs\"}")!;
        var allow = JsonNode.Parse(ClaudeProtocol.Allow("r1", input, JsonNode.Parse("[{\"type\":\"setMode\"}]")))!["response"]!;
        Assert.Equal("r1", (string?)allow["request_id"]);
        Assert.Equal("a.cs", (string?)allow["response"]!["updatedInput"]!["file_path"]);
        Assert.Equal("setMode", (string?)allow["response"]!["updatedPermissions"]![0]!["type"]);
        Assert.Equal("deny", (string?)JsonNode.Parse(ClaudeProtocol.Deny("r2", "no"))!["response"]!["response"]!["behavior"]);
        Assert.Equal("error", (string?)JsonNode.Parse(ClaudeProtocol.Refuse("r3", "unknown"))!["response"]!["subtype"]);
    }

    [Fact]
    public void SettingsRequestsUseTheirOwnShape()
    {
        Assert.Equal("high", (string?)JsonNode.Parse(ClaudeProtocol.SetEffort("a", "high"))!["request"]!["settings"]!["effortLevel"]);
        Assert.True((bool?)JsonNode.Parse(ClaudeProtocol.SetFastMode("a", true))!["request"]!["settings"]!["fastMode"]);
        Assert.Null(JsonNode.Parse(ClaudeProtocol.SetModel("a", null))!["request"]!["model"]);
        Assert.Throws<ArgumentException>(() => ClaudeProtocol.SetMode("a", "bypassPermissions"));
    }

    [Theory]
    [InlineData("install", "a@b", "local", "plugin install --scope local a@b")]
    [InlineData("uninstall", "a@b", "user", "plugin uninstall --scope user a@b")]
    [InlineData("update", "a@b", "user", "plugin update --scope user a@b")]
    [InlineData("disable", "a@b", "local", "plugin disable --scope local a@b")]
    [InlineData("addMarket", "anthropics/x", "", "plugin marketplace add \"anthropics/x\"")]
    [InlineData("addMarket", "C:\\My Tools\\m", "", "plugin marketplace add \"C:\\My Tools\\m\"")]
    [InlineData("addMarket", "https://a.example/m.git#v1", "", "plugin marketplace add \"https://a.example/m.git#v1\"")]
    [InlineData("removeMarket", "team-tools", "", "plugin marketplace remove team-tools")]
    [InlineData("refreshMarket", "team-tools", "", "plugin marketplace update team-tools")]
    public void PluginActionsAreBuiltFromSafeParts(string action, string name, string scope, string expected) =>
        Assert.Equal(expected, ClaudeCommand.PluginChange(action, name, scope));

    [Theory]
    [InlineData("install", "a b", "user")]
    [InlineData("install", "a@b", "managed")]
    [InlineData("addMarket", "", "")]
    [InlineData("addMarket", "--scope", "")]
    [InlineData("addMarket", "a\" & calc", "")]
    [InlineData("addMarket", "a%PATH%", "")]
    [InlineData("addMarket", "C:\\x\\", "")]
    [InlineData("removeMarket", "-y", "")]
    [InlineData("other", "a@b", "user")]
    public void PluginActionsRejectUnsafeParts(string action, string name, string scope) =>
        Assert.Throws<ArgumentException>(() => ClaudeCommand.PluginChange(action, name, scope));
}
