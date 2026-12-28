using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class SetupTests
{
    private const string Exe = @"C:\tools\claude.exe";
    private readonly DateTimeOffset time = new(2026, 12, 28, 9, 0, 0, TimeSpan.Zero);
    private string version = "2.1.358 (Claude Code)\n";
    private string status = "{\"loggedIn\":true,\"authMethod\":\"claude.ai\"}";
    private string[] installs = { Exe };

    private JsonObject Look() => new SetupCheck(() => installs, () => null, (_, arguments) => arguments == "--version" ? version : status, () => time).Look();

    [Fact]
    public void NothingIsRunWithoutAClaude()
    {
        installs = Array.Empty<string>();
        Assert.Equal("{\"kind\":\"setup\",\"claude\":null,\"others\":[],\"git\":false}", Look().ToJsonString());
    }

    [Fact]
    public void TellsVersionOtherCopiesAndSignIn()
    {
        installs = new[] { Exe, @"C:\npm\claude.cmd" };
        var found = Look();
        Assert.Equal("2.1.358", (string?)found["version"]);
        Assert.Equal(@"C:\npm\claude.cmd", (string?)found["others"]![0]);
        Assert.True((bool)found["signedIn"]!);
        Assert.Null(found["key"]);
        Assert.Null(found["days"]);
    }

    [Fact]
    public void NeverPassesTheEmailOn()
    {
        status = "{\"loggedIn\":true,\"authMethod\":\"claude.ai\",\"email\":\"me@example.com\",\"orgName\":\"Example\",\"storedClaudeAiLogin\":true,"
            + "\"apiKeySource\":\"me@example.com\"}";
        Assert.DoesNotContain("xample", Look().ToJsonString());
    }

    [Fact]
    public void NamesTheKeyThatWinsOverThePlan()
    {
        status = "{\"loggedIn\":true,\"authMethod\":\"claude.ai\",\"storedClaudeAiLogin\":true,\"apiKeySource\":\"ANTHROPIC_API_KEY\"}";
        Assert.Equal("ANTHROPIC_API_KEY", (string?)Look()["key"]);
        status = "{\"loggedIn\":true,\"authMethod\":\"api_key\",\"storedClaudeAiLogin\":false,\"apiKeySource\":\"ANTHROPIC_API_KEY\"}";
        Assert.Null(Look()["key"]);
    }

    [Theory]
    [InlineData("2026-12-31T08:00:00Z", 2)]
    [InlineData("2026-12-28T10:00:00Z", 0)]
    [InlineData("2026-12-27T10:00:00Z", -1)]
    public void CountsTheDaysLeft(string ends, int days)
    {
        status = $"{{\"loggedIn\":true,\"loginExpiresAt\":\"{ends}\"}}";
        Assert.Equal(days, (int)Look()["days"]!);
    }

    [Fact]
    public void AnOlderClaudeWithoutTheReportLeavesSignInOpen()
    {
        status = "error: unknown command 'auth'";
        var found = Look();
        Assert.Null(found["signedIn"]);
        Assert.Null(found["problem"]);
    }

    [Fact]
    public void SaysWhyClaudeDoesNotStart()
    {
        version = "This program is blocked.";
        var found = Look();
        Assert.Equal("This program is blocked.", (string?)found["problem"]);
        Assert.Null(found["version"]);
        Assert.Null(found["signedIn"]);
    }

    [Fact]
    public void ListsEveryCopyOnce()
    {
        var copies = new[] { @"C:\a\claude.exe", @"C:\a\claude.cmd", @"C:\npm\claude.cmd" };
        Assert.Equal(new[] { @"C:\a\claude.exe", @"C:\npm\claude.cmd" }, ClaudeLocator.All(@"C:\a;C:\A;C:\npm", @"C:\Users\u", @"C:\x", copies.Contains));
    }
}
