using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class SaveHookTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("save hook ").FullName;
    private readonly BlockingCollection<JsonNode> sent = [];

    public SaveHookTests()
    {
        File.WriteAllText(Path.Combine(root, "Order.cs"), "");
        File.WriteAllText(Path.Combine(root, "Tax.cs"), "");
    }

    public void Dispose() => Directory.Delete(root, true);

    private string Saved(string tool, string field, string value, bool all = false)
    {
        var wanted = SaveHook.Wanted(new JsonObject { ["cwd"] = root, ["tool_name"] = tool, ["tool_input"] = new JsonObject { [field] = value.Replace("<root>", root).Replace("<unix>", "/" + char.ToLowerInvariant(root[0]) + root[2..].Replace('\\', '/')) } }, all);
        return wanted == null ? "nothing" : string.Join(" ", new[] { "Order.cs", "Tax.cs", "~vs1.txt" }.Where(f => wanted(Path.Combine(root, f).ToUpperInvariant())));
    }

    [Theory]
    [InlineData("Read", "file_path", @"<root>\Order.cs", "Order.cs")]
    [InlineData("Edit", "file_path", @"<root>\sub\..\Order.cs", "Order.cs")]
    [InlineData("MultiEdit", "file_path", "Order.cs", "Order.cs")]
    [InlineData("Write", "file_path", @"<root>\New.cs", "nothing")]
    [InlineData("NotebookEdit", "notebook_path", @"<root>\Tax.cs", "Tax.cs")]
    [InlineData("Read", "path", "Order.cs", "nothing")]
    [InlineData("Grep", "path", "Order.cs", "nothing")]
    [InlineData("Bash", "command", "cat Order.cs", "Order.cs")]
    [InlineData("Bash", "command", "head -20 \"<unix>/Order.cs\" './Tax.cs' | tail -3", "Order.cs Tax.cs")]
    [InlineData("Bash", "command", "sed -n '1,$p' Order.cs", "Order.cs")]
    [InlineData("PowerShell", "command", @"get-content '<root>\Order.cs'", "Order.cs")]
    [InlineData("Bash", "command", "category Order.cs", "nothing")]
    [InlineData("Bash", "command", "npm test Order.cs", "nothing")]
    [InlineData("Bash", "command", "cat", "nothing")]
    public void SavesOnlyWhatIsNamed(string tool, string field, string value, string saved) => Assert.Equal(saved, Saved(tool, field, value));

    [Theory]
    [InlineData("Edit", "file_path", "new/../Order.cs", "Order.cs")]
    [InlineData("MultiEdit", "file_path", "Order.cs", "Order.cs")]
    [InlineData("Write", "file_path", "New.cs", "New.cs")]
    [InlineData("NotebookEdit", "notebook_path", "Note.ipynb", "Note.ipynb")]
    [InlineData("Read", "file_path", "Order.cs", null)]
    [InlineData("Bash", "command", "del Order.cs", null)]
    [InlineData("Edit", "file_path", "", null)]
    public void KnowsWhichFileAnEditChanges(string tool, string field, string value, string? changed) =>
        Assert.Equal(changed == null ? null : Path.Combine(root, changed), SaveHook.Changes(new JsonObject { ["cwd"] = root, ["tool_name"] = tool, ["tool_input"] = new JsonObject { [field] = value } }));

    [Theory]
    [InlineData("Bash", "command", "npm test", "Order.cs Tax.cs")]
    [InlineData("Read", "file_path", "Order.cs", "Order.cs")]
    public void TheSettingSavesAllFilesBeforeCommandsOnly(string tool, string field, string value, string saved) => Assert.Equal(saved, Saved(tool, field, value, true));

    private ToolServer Server(Func<CancellationToken, Task<string?>> save) => new([], line => sent.Add(JsonNode.Parse(line)!), (_, cancel) => save(cancel)) { SaveLimit = TimeSpan.FromMilliseconds(300) };

    private static bool Ask(ToolServer server, string callback = SaveHook.Id) =>
        server.Handle("h1", new JsonObject { ["subtype"] = "hook_callback", ["callback_id"] = callback, ["input"] = new JsonObject() });

    private string Answer()
    {
        Assert.True(sent.TryTake(out var answer, TimeSpan.FromSeconds(10)));
        Assert.Equal("h1", (string?)answer["response"]!["request_id"]);
        var response = answer["response"]!["response"]!;
        if (response.AsObject().Count == 0) return "go on";
        Assert.Equal(("PreToolUse", "deny"), ((string?)response["hookSpecificOutput"]!["hookEventName"], (string?)response["hookSpecificOutput"]!["permissionDecision"]));
        return (string)response["hookSpecificOutput"]!["permissionDecisionReason"]!;
    }

    [Fact]
    public void AnswersTheHook()
    {
        Assert.True(Ask(Server(_ => Task.FromResult<string?>(null))));
        Assert.Equal("go on", Answer());
        Ask(Server(_ => Task.FromResult<string?>("Order.cs is read-only.")));
        Assert.Equal("Order.cs is read-only. Ask the user to save it, then try again.", Answer());
        Ask(Server(_ => throw new InvalidOperationException("Broken.")));
        Assert.StartsWith("Broken.", Answer());
        Assert.False(Ask(Server(_ => Task.FromResult<string?>(null)), "other"));
        Assert.False(Ask(new ToolServer([], _ => { })));
    }

    [Fact]
    public async Task GivesUpWhenSavingTakesTooLong()
    {
        var stopped = new TaskCompletionSource();
        Ask(Server(async cancel =>
        {
            using (cancel.Register(stopped.SetResult)) await Task.Delay(Timeout.Infinite, cancel);
            return null;
        }));
        Assert.Contains("in time", Answer());
        await stopped.Task.WaitAsync(TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task ACancelledHookGetsNoAnswer()
    {
        var stopped = new TaskCompletionSource();
        var server = Server(async cancel =>
        {
            using (cancel.Register(stopped.SetResult)) await Task.Delay(Timeout.Infinite, cancel);
            return null;
        });
        server.SaveLimit = TimeSpan.FromSeconds(30);
        Ask(server);
        server.Cancel("h1");
        await stopped.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.False(sent.TryTake(out _, 200));
    }
}
