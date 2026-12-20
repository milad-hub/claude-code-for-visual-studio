using System.Text.Json.Nodes;
using Parley.Core;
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
    public void UserMessagesStayOnOneLine()
    {
        var line = ClaudeProtocol.User("one\ntwo \"three\" ✓", new[] { new ImageAttachment("image/png", "AAAA") });
        Assert.DoesNotContain('\n', line);
        var content = JsonNode.Parse(line)!["message"]!["content"]!.AsArray();
        Assert.Equal("image/png", (string?)content[0]!["source"]!["media_type"]);
        Assert.Equal("one\ntwo \"three\" ✓", (string?)content[1]!["text"]);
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
}
