using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class ToolTests
{
    private readonly BlockingCollection<JsonNode> sent = [];
    private readonly TaskCompletionSource stopped = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly ToolServer server;
    private bool offered;

    public ToolTests() => server = new ToolServer(
    [
        new Tool("echo", "Says it back", (input, _) => Task.FromResult(new ToolResult((string)input["text"]!))) { ReadOnly = true, WithoutAsking = true, Properties = """{"text":{"type":"string"}}""" },
        new Tool("hidden", "Only when switched on", (_, _) => Task.FromResult(new ToolResult("seen"))) { WithoutAsking = true, Offered = () => offered },
        new Tool("broken", "Always fails", (_, _) => throw new InvalidOperationException("The solution is still loading.")),
        new Tool("wait", "Waits", async (_, cancel) =>
        {
            try
            {
                await Task.Delay(Timeout.Infinite, cancel);
            }
            finally
            {
                stopped.SetResult();
            }
            return new ToolResult("");
        }),
    ], line => sent.Add(JsonNode.Parse(line)!));

    private bool Ask(string outer, string message) =>
        server.Handle(outer, JsonNode.Parse($$"""{"subtype":"mcp_message","server_name":"visual-studio","message":{{message}} }""")!.AsObject());

    private void Call(string outer, int inner, string tool, string arguments = "{}") =>
        Ask(outer, $$"""{"jsonrpc":"2.0","id":{{inner}},"method":"tools/call","params":{"name":"{{tool}}","arguments":{{arguments}} } }""");

    private JsonNode Reply(string outer)
    {
        Assert.True(sent.TryTake(out var answer, TimeSpan.FromSeconds(10)));
        Assert.Equal(outer, (string?)answer["response"]!["request_id"]);
        return answer["response"]!["response"]!["mcp_response"]!;
    }

    private void NothingMore() => Assert.False(sent.TryTake(out _, 200));

    [Fact]
    public void ListsItsTools()
    {
        Ask("a", """{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-11-25"}}""");
        Assert.Equal("2025-11-25", (string?)Reply("a")["result"]!["protocolVersion"]);
        Ask("b", """{"jsonrpc":"2.0","method":"notifications/initialized"}""");
        Assert.Equal("""{"jsonrpc":"2.0","id":0,"result":{}}""", Reply("b").ToJsonString());
        Ask("c", """{"jsonrpc":"2.0","id":1,"method":"tools/list"}""");
        var tools = Reply("c")["result"]!["tools"]!.AsArray();
        Assert.Equal(["echo", "broken", "wait"], tools.Select(t => (string)t!["name"]!));
        Assert.Equal("""{"type":"object","properties":{"text":{"type":"string"}}}""", tools[0]!["inputSchema"]!.ToJsonString());
        Assert.True((bool)tools[0]!["annotations"]!["readOnlyHint"]!);
        Assert.False((bool)tools[1]!["annotations"]!["readOnlyHint"]!);
        Ask("d", """{"jsonrpc":"2.0","id":2,"method":"ping"}""");
        Assert.NotNull(Reply("d")["result"]);
    }

    [Fact]
    public void AToolThatIsSwitchedOffDoesNotExist()
    {
        bool Allowed() => server.Handle("p", JsonNode.Parse("""{"subtype":"can_use_tool","tool_name":"mcp__visual-studio__hidden","input":{},"mcp_server":{"name":"visual-studio","source":"sdk"}}""")!.AsObject());
        Call("a", 1, "hidden");
        Assert.Equal("Unknown tool: hidden", (string?)Reply("a")["error"]!["message"]);
        Assert.False(Allowed());
        offered = true;
        Ask("b", """{"jsonrpc":"2.0","id":2,"method":"tools/list"}""");
        Assert.Contains("hidden", Reply("b")["result"]!["tools"]!.AsArray().Select(t => (string)t!["name"]!));
        Call("c", 3, "hidden");
        Assert.Equal("seen", (string?)Reply("c")["result"]!["content"]![0]!["text"]);
        Assert.True(Allowed());
    }

    [Fact]
    public void RunsAToolAndReportsItsError()
    {
        Call("a", 7, "echo", """{"text":"hello"}""");
        var answer = Reply("a");
        Assert.Equal(7, (int)answer["id"]!);
        Assert.Equal("hello", (string?)answer["result"]!["content"]![0]!["text"]);
        Assert.Null(answer["result"]!["isError"]);
        Call("b", 8, "broken");
        var failed = Reply("b")["result"]!;
        Assert.True((bool)failed["isError"]!);
        Assert.Equal("The solution is still loading.", (string?)failed["content"]![0]!["text"]);
        Call("c", 9, "echo", """{"other":1}""");
        Assert.True((bool)Reply("c")["result"]!["isError"]!);
    }

    [Theory]
    [InlineData("""{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"nope","arguments":{}}}""", -32602, "Unknown tool: nope")]
    [InlineData("""{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"echo","arguments":[1]}}""", -32602, "The arguments must be an object.")]
    [InlineData("""{"jsonrpc":"2.0","id":3,"method":"tools/call"}""", -32602, "Unknown tool: ")]
    [InlineData("""{"jsonrpc":"2.0","id":3,"method":"resources/list"}""", -32601, "Unknown method: resources/list")]
    public void WrongRequestsGetAnError(string message, int code, string text)
    {
        Ask("a", message);
        var error = Reply("a")["error"]!;
        Assert.Equal(code, (int)error["code"]!);
        Assert.Equal(text, (string?)error["message"]);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ACancelledCallStopsWithoutAnAnswerWhileOthersGoOn(bool byNotice)
    {
        Call("slow", 4, "wait");
        Call("quick", 5, "echo", """{"text":"meanwhile"}""");
        Assert.Equal("meanwhile", (string?)Reply("quick")["result"]!["content"]![0]!["text"]);
        Assert.False(stopped.Task.IsCompleted);
        if (byNotice)
        {
            Ask("notice", """{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":4}}""");
            Reply("notice");
        }
        else server.Cancel("slow");
        await stopped.Task.WaitAsync(TimeSpan.FromSeconds(10));
        NothingMore();
    }

    [Fact]
    public async Task ClosingStopsCallsAndSendsNothing()
    {
        Call("slow", 4, "wait");
        server.Dispose();
        await stopped.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Call("late", 5, "echo", """{"text":"late"}""");
        NothingMore();
    }

    [Theory]
    [InlineData("mcp__visual-studio__echo", "visual-studio", "sdk", true)]
    [InlineData("mcp__visual-studio__broken", "visual-studio", "sdk", false)]
    [InlineData("mcp__visual-studio__echo", "visual-studio", "project", false)]
    [InlineData("mcp__visual-studio__echo", "other", "sdk", false)]
    [InlineData("echo", "visual-studio", "sdk", false)]
    public void OnlyItsOwnMarkedToolsRunWithoutAsking(string tool, string name, string source, bool allowed)
    {
        var request = JsonNode.Parse($$"""{"subtype":"can_use_tool","tool_name":"{{tool}}","mcp_server":{"name":"{{name}}","source":"{{source}}"},"input":{"text":"x"} }""")!.AsObject();
        Assert.Equal(allowed, server.Handle("p", request));
        if (allowed) Assert.Equal("""{"behavior":"allow","updatedInput":{"text":"x"}}""", sent.Take()["response"]!["response"]!.ToJsonString());
        else NothingMore();
        Assert.False(server.Handle("q", JsonNode.Parse($$"""{"subtype":"can_use_tool","tool_name":"{{tool}}","input":{} }""")!.AsObject()));
        Assert.False(server.Handle("r", JsonNode.Parse("""{"subtype":"mcp_message","server_name":"other","message":{"id":1,"method":"tools/list"}}""")!.AsObject()));
    }

    [Fact]
    public void LongResultsAreCutAndSaySo()
    {
        Assert.Equal("2 errors\na\nb", new ToolResult("2 errors", ["a", "b"]).ToString());
        var many = new ToolResult("", Enumerable.Range(1, 130).Select(i => $"row {i}").ToArray()).ToString().Split('\n');
        Assert.Equal((101, "row 1", "row 100", "30 more entries were left out."), (many.Length, many[0], many[99], many[100]));
        var wide = new ToolResult("head", Enumerable.Repeat(new string('x', 6000), 5).ToArray()).ToString();
        Assert.EndsWith("\n2 more entries were left out.", wide);
        Assert.InRange(wide.Length, 18000, 20100);
        Assert.EndsWith("5 more characters and 1 more entries were left out.", new ToolResult(new string('x', 20005), ["a"]).ToString());
    }
}
