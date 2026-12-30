using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class ControllerTests : IDisposable
{
    private const string FakeCli = """
        @echo off
        node "%~dp0fake.js" %*
        """;

    private const string FakeScript = """
        const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
        out({ type: 'args', args: process.argv.slice(2) });
        require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
          const m = JSON.parse(line);
          out({ type: 'echo', message: m });
          if (m.type === 'control_request' && m.request.subtype === 'get_settings') out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: { applied: { effort: 'high' }, effective: { switchModelsOnFlag: false, env: { TOKEN: 'secret' } } } } });
          const text = m.type === 'user' ? m.message.content.at(-1).text : '';
          if (text === 'ask') out({ type: 'control_request', request_id: 'p1', request: { subtype: 'can_use_tool', tool_name: 'Write', input: { file_path: 'a' }, permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] } });
          if (text === 'subagent') out({ type: 'control_request', request_id: 'p1', request: { subtype: 'can_use_tool', tool_name: 'Write', agent_id: 'a1', input: { file_path: 'a' } } });
          if (text === 'hook') out({ type: 'control_request', request_id: 'h1', request: { subtype: 'hook_callback' } });
          if (text === 'flag') out({ type: 'control_request', request_id: 'd1', request: { subtype: 'request_user_dialog', dialog_kind: 'refusal_fallback_prompt', payload: {} } });
          if (text === 'init') out({ type: 'system', subtype: 'init', session_id: '4f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f' });
          if (text.startsWith('raw ')) out(JSON.parse(text.slice(4)));
          if (text === 'crash') { console.error('boom'); process.exit(2); }
        });
        """;

    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly BlockingCollection<JsonNode> messages = [];
    private readonly ChatController chat;

    public ControllerTests()
    {
        File.WriteAllText(Path.Combine(root, "claude.cmd"), FakeCli);
        File.WriteAllText(Path.Combine(root, "fake.js"), FakeScript);
        chat = new ChatController(m => messages.Add(JsonNode.Parse(m)!), () => Path.Combine(root, "claude.cmd"), new SessionStore(root)) { Folder = root };
    }

    public void Dispose()
    {
        chat.Dispose();
        for (var i = 0; i < 40; i++)
            try
            {
                Directory.Delete(root, true);
                return;
            }
            catch (IOException)
            {
                Thread.Sleep(100);
            }
    }

    private bool Do(string json) => chat.Handle(JsonElement.Parse(json));

    private JsonNode Next(Func<JsonNode, bool> match)
    {
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        while (true)
        {
            var message = messages.Take(limit.Token);
            if (match(message)) return message;
        }
    }

    [Fact]
    public void SendNowStopsTheStepAndKeepsTheQueue()
    {
        const string id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        Do("""{"kind":"start"}""");
        Do($$"""{"kind":"send","id":"{{id}}","text":"now","now":true}""");
        Assert.Equal("now", (string?)Echo("user")["priority"]);
        Assert.False((bool?)Request("interrupt")["cancel_queued"]);
        Do($$"""{"kind":"cancelQueued","id":"{{id}}"}""");
        Assert.Equal(id, (string?)Request("cancel_async_message")["message_uuid"]);
        Do("""{"kind":"interrupt"}""");
        Assert.True((bool?)Request("interrupt")["cancel_queued"]);
    }

    private JsonNode Request(string subtype) => Next(m => (string?)m["event"]?["message"]?["request"]?["subtype"] == subtype)["event"]!["message"]!["request"]!;

    private JsonNode Echo(string type) => Next(m => (string?)m["event"]?["type"] == "echo" && (string?)m["event"]!["message"]!["type"] == type)["event"]!["message"]!;

    [Fact]
    public void StartsWithOptionsAndHidesOtherSettings()
    {
        Do("""{"kind":"start","model":"opus","effort":"high","mode":"plan"}""");
        var args = Next(m => (string?)m["event"]?["type"] == "args")["event"]!["args"]!.ToJsonString();
        Assert.Contains("\"--model\",\"opus\",\"--effort\",\"high\",\"--permission-mode\",\"plan\"", args);
        var settings = Next(m => (string?)m["event"]?["type"] == "control_response").ToJsonString();
        Assert.Contains("\"effort\":\"high\"", settings);
        Assert.Contains("\"switchOnFlag\":false", settings);
        Assert.DoesNotContain("secret", settings);
    }

    [Fact]
    public void AnAnswerUsesTheTextTheUserTyped()
    {
        var file = Path.GetTempFileName();
        try
        {
            File.WriteAllText(file, "one\ntwo\n");
            Do("""{"kind":"start"}""");
            FromCli("e1", new JsonObject { ["subtype"] = "can_use_tool", ["tool_name"] = "Edit", ["input"] = new JsonObject { ["file_path"] = file, ["old_string"] = "two", ["new_string"] = "2" } }.ToJsonString());
            Next(m => (string?)m["event"]?["type"] == "control_request");
            var shown = chat.Proposed("e1")!;
            chat.Change("forged", shown, "mine");
            chat.Change("e1", shown, "one\r\n2\r\n");
            chat.Change("e1", shown, "one\nmine\n");
            Do("""{"kind":"answer","id":"e1","allow":true}""");
            var input = Echo("control_response")["response"]!["response"]!["updatedInput"]!;
            Assert.Equal((file, "one\ntwo\n", "one\nmine\n"), ((string?)input["file_path"], (string?)input["old_string"], (string?)input["new_string"]));
        }
        finally
        {
            File.Delete(file);
        }
    }

    [Fact]
    public void AYesToAPlanUsesTheTextTheUserTyped()
    {
        Do("""{"kind":"start"}""");
        FromCli("p1", new JsonObject { ["subtype"] = "can_use_tool", ["tool_name"] = "ExitPlanMode", ["input"] = new JsonObject { ["plan"] = "1. tea\n", ["planFilePath"] = "a.md" } }.ToJsonString());
        Next(m => (string?)m["event"]?["type"] == "control_request");
        var shown = chat.Proposed("p1")!;
        Assert.True(shown.IsPlan && shown.Editable && shown.After == "1. tea\n");
        Assert.Throws<InvalidOperationException>(() => chat.Change("p1", shown, " \r\n"));
        chat.Change("p1", shown, "1. coffee\r\n");
        Do("""{"kind":"answer","id":"p1","allow":true,"mode":"default"}""");
        var input = Echo("control_response")["response"]!["response"]!["updatedInput"]!;
        Assert.Equal(("1. coffee\n", "a.md"), ((string?)input["plan"], (string?)input["planFilePath"]));
    }

    [Fact]
    public void ASideQuestionIsAControlRequestAndNoMessage()
    {
        Do("""{"kind":"start"}""");
        Do("""{"kind":"sideQuestion","number":7,"question":"  "}""");
        Do("""{"kind":"sideQuestion","number":7,"question":" why? "}""");
        var asked = Next(m => (string?)m["event"]?["message"]?["request"]?["subtype"] == "side_question")["event"]!["message"]!;
        Assert.Equal("why?", (string?)asked["request"]!["question"]);
        Assert.StartsWith("sideQuestion-7-", (string?)asked["request_id"]);
    }

    [Fact]
    public void AnAnswerUsesThePartsThatWerePicked()
    {
        Do("""{"kind":"start"}""");
        FromCli("e1", """{"subtype":"can_use_tool","tool_name":"Edit","input":{"file_path":"C:\\a.cs","old_string":"one\ntwo","new_string":"1\n2"}}""");
        Next(m => (string?)m["event"]?["type"] == "control_request");
        Do("""{"kind":"pick","id":"forged","text":"x"}""");
        Do("""{"kind":"pick","id":"e1","text":"one\n2"}""");
        Do("""{"kind":"pick","id":"e1","text":"one\ntwo"}""");
        Do("""{"kind":"pick","id":"e1","text":"1\ntwo"}""");
        Do("""{"kind":"answer","id":"e1","allow":true}""");
        Assert.Equal("""{"file_path":"C:\\a.cs","old_string":"one\ntwo","new_string":"1\ntwo"}""", Echo("control_response")["response"]!["response"]!["updatedInput"]!.ToJsonString());
    }

    [Fact]
    public void AnswersUseTheRequestTheCliSent()
    {
        Do("""{"kind":"start"}""");
        Do("""{"kind":"send","text":"ask"}""");
        Next(m => (string?)m["event"]?["type"] == "control_request");
        Do("""{"kind":"answer","id":"forged","allow":true}""");
        Do("""{"kind":"answer","id":"p1","allow":true,"always":true,"answers":{"x":"y"},"mode":"auto"}""");
        var answer = Echo("control_response")["response"]!;
        Assert.Equal("p1", (string?)answer["request_id"]);
        Assert.Equal("""{"file_path":"a"}""", answer["response"]!["updatedInput"]!.ToJsonString());
        Assert.Equal("acceptEdits", (string?)answer["response"]!["updatedPermissions"]![0]!["mode"]);
    }

    [Theory]
    [InlineData("ExitPlanMode", "default", null)]
    [InlineData("ExitPlanMode", "somethingElse", null)]
    [InlineData("AskUserQuestion", null, "tea")]
    public void PlansAndQuestionsAreAnsweredInTheirOwnWay(string tool, string? mode, string? drink)
    {
        Do("""{"kind":"start"}""");
        var request = new { type = "control_request", request_id = "p1", request = new { subtype = "can_use_tool", tool_name = tool, input = new { a = 1 } } };
        Do(JsonSerializer.Serialize(new { kind = "send", text = "raw " + JsonSerializer.Serialize(request) }));
        Next(m => (string?)m["event"]?["type"] == "control_request");
        Do($$$"""{"kind":"answer","id":"p1","allow":true,"answers":{"Drink?":"tea"},"mode":"{{{mode}}}"}""");
        var answer = Echo("control_response")["response"]!["response"]!;
        Assert.Equal(drink, (string?)answer["updatedInput"]!["answers"]?["Drink?"]);
        Assert.Equal(mode == "default" ? mode : null, (string?)answer["updatedPermissions"]?[0]!["mode"]);
    }

    [Fact]
    public void PlainNoStopsTheTurnAndUnknownRequestsAreRefused()
    {
        Do("""{"kind":"start"}""");
        Do("""{"kind":"send","text":"ask"}""");
        Next(m => (string?)m["event"]?["type"] == "control_request");
        Do("""{"kind":"answer","id":"p1","allow":false}""");
        var answer = Echo("control_response")["response"]!["response"]!;
        Assert.Equal("deny", (string?)answer["behavior"]);
        Assert.True((bool?)answer["interrupt"]);
        Do("""{"kind":"send","text":"hook"}""");
        Assert.Equal("error", (string?)Echo("control_response")["response"]!["subtype"]);
    }

    [Theory]
    [InlineData("retry_fallback", "completed")]
    [InlineData("edit_prompt", "completed")]
    [InlineData("something_else", "cancelled")]
    public void FlaggedMessagesAcceptOnlyKnownChoices(string choice, string behavior)
    {
        Do("""{"kind":"start"}""");
        Do("""{"kind":"send","text":"flag"}""");
        Next(m => (string?)m["event"]?["type"] == "control_request");
        Do($$"""{"kind":"answer","id":"d1","allow":true,"choice":"{{choice}}"}""");
        var answer = Echo("control_response")["response"]!["response"]!;
        Assert.Equal(behavior, (string?)answer["behavior"]);
        Assert.Equal(behavior == "completed" ? choice : null, (string?)answer["result"]);
    }

    [Theory]
    [InlineData("""{"kind":"answer","id":"ID","allow":true}""", null)]
    [InlineData("""{"kind":"answer","id":"ID","allow":false}""", "The user said no. Stop and wait for their next message.")]
    [InlineData("""{"kind":"answer","id":"ID","allow":false,"message":"Look at the log"}""", "Look at the log")]
    public async Task AsksTheUserItself(string answer, string? expected)
    {
        Do("""{"kind":"start"}""");
        var asking = chat.ConfirmAsync("get_debug_values", new JsonObject { ["function"] = "Total()" }, CancellationToken.None);
        var shown = Next(m => (string?)m["event"]?["request"]?["subtype"] == "can_use_tool")["event"]!;
        Assert.Equal(("mcp__visual-studio__get_debug_values", "Total()", "sdk"), ((string?)shown["request"]!["tool_name"], (string?)shown["request"]!["input"]!["function"], (string?)shown["request"]!["mcp_server"]!["source"]));
        Assert.False(asking.IsCompleted);
        Do(answer.Replace("ID", (string?)shown["request_id"]));
        Assert.Equal(expected, await asking.WaitAsync(TimeSpan.FromSeconds(5)));
        Assert.DoesNotContain(messages, m => (string?)m["event"]?["message"]?["type"] == "control_response");
    }

    [Fact]
    public async Task AWithdrawnQuestionDisappears()
    {
        Do("""{"kind":"start"}""");
        using var stop = new CancellationTokenSource();
        var asking = chat.ConfirmAsync("get_debug_values", [], stop.Token);
        var id = (string?)Next(m => (string?)m["event"]?["type"] == "control_request")["event"]!["request_id"];
        stop.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => asking);
        Assert.Equal(id, (string?)Next(m => (string?)m["event"]?["type"] == "control_cancel_request")["event"]!["request_id"]);
    }

    [Fact]
    public void TheDebuggerSwitchChangesTheToolsWithoutARestart()
    {
        chat.Tools = [new Tool("seen", "", (_, _) => Task.FromResult(new ToolResult(""))) { Offered = () => chat.ReadsDebugger }];
        Do("""{"kind":"start"}""");
        Assert.False(chat.ReadsDebugger);
        Do("""{"kind":"setReadDebugger","on":true}""");
        Assert.True(chat.ReadsDebugger);
        var notice = Next(m => (string?)m["event"]?["message"]?["request"]?["subtype"] == "mcp_message")["event"]!["message"]!["request"]!;
        Assert.Equal(("visual-studio", "notifications/tools/list_changed"), ((string?)notice["server_name"], (string?)notice["message"]!["method"]));
        Do("""{"kind":"start"}""");
        Assert.False(chat.ReadsDebugger);
        Do("""{"kind":"start","readDebugger":true}""");
        Assert.True(chat.ReadsDebugger);
    }

    [Theory]
    [InlineData("form", "accept", """{"action":"accept","content":{"name":"Corner"}}""")]
    [InlineData("form", "decline", """{"action":"decline"}""")]
    [InlineData("form", "other", """{"action":"cancel"}""")]
    [InlineData("url", "accept", """{"action":"accept"}""")]
    public void AnswersAFormWithItsOwnFieldsOnly(string mode, string action, string expected)
    {
        var schema = mode == "form" ? ""","requested_schema":{"type":"object","properties":{"name":{"type":"string"}}}""" : "";
        Do("""{"kind":"start"}""");
        Do(new JsonObject { ["kind"] = "send", ["text"] = """raw {"type":"control_request","request_id":"f1","request":{"subtype":"elicitation","mode":"MODE"SCHEMA}}""".Replace("MODE", mode).Replace("SCHEMA", schema) }.ToJsonString());
        Next(m => (string?)m["event"]?["request"]?["subtype"] == "elicitation");
        Do("""{"kind":"answer","id":"f1","allow":true}""");
        Do(new JsonObject { ["kind"] = "answerForm", ["id"] = "f1", ["action"] = action, ["content"] = new JsonObject { ["name"] = "Corner", ["extra"] = 1 } }.ToJsonString());
        var answer = Next(m => (string?)m["event"]?["message"]?["type"] == "control_response" && (string?)m["event"]!["message"]!["response"]!["request_id"] == "f1");
        Assert.Equal(expected, answer["event"]!["message"]!["response"]!["response"]!.ToJsonString());
    }

    [Theory]
    [InlineData("ask", "", true)]
    [InlineData("ask", ",\"message\":\"Use tabs\"", false)]
    [InlineData("subagent", "", false)]
    public void NoStopsTheReplyButNotASubagent(string from, string extra, bool stops)
    {
        Do("""{"kind":"start"}""");
        Do($$"""{"kind":"send","text":"{{from}}"}""");
        Next(m => (string?)m["event"]?["type"] == "control_request");
        Do($$"""{"kind":"answer","id":"p1","allow":false{{extra}}}""");
        Assert.Equal(stops, (bool?)Echo("control_response")["response"]!["response"]!["interrupt"]);
    }

    [Theory]
    [InlineData("default", "acceptEdits", "default")]
    [InlineData("plan", "acceptEdits", "plan")]
    [InlineData("acceptEdits", "acceptEdits", "acceptEdits")]
    [InlineData("acceptEdits", "default", "default")]
    [InlineData("auto", "acceptEdits", "default")]
    [InlineData("bypassPermissions", "bypassPermissions", "default")]
    [InlineData("auto", null, null)]
    [InlineData(null, "acceptEdits", "acceptEdits")]
    public void AReopenedSessionKeepsItsModeButNeverGetsALooserOne(string? used, string? preferred, string? expected)
    {
        const string id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        var project = Directory.CreateDirectory(Path.Combine(root, "projects", SessionStore.EncodeFolder(root))).FullName;
        File.WriteAllText(Path.Combine(project, id + ".jsonl"), used == null ? "{}\n" : $$"""{"type":"user","uuid":"u1","permissionMode":"{{used}}"}""" + "\n");
        Do(new JsonObject { ["kind"] = "start", ["resume"] = id, ["reopened"] = true, ["mode"] = preferred }.ToJsonString());
        var args = Next(m => (string?)m["event"]?["type"] == "args")["event"]!["args"]!.AsArray().Select(a => (string)a!).ToList();
        var at = args.IndexOf("--permission-mode");
        Assert.Equal(expected, at < 0 ? null : args[at + 1]);
    }

    [Fact]
    public void TheMcpCardLearnsWhichServersHaveAMistake()
    {
        File.WriteAllText(Path.Combine(root, ".mcp.json"), """{"mcpServers":{"docs":{"url":"https://example.com"}}}""");
        Do("""{"kind":"start"}""");
        Do("""{"kind":"panel","name":"mcp_status"}""");
        var problem = Next(m => (string?)m["kind"] == "mcpProblems")["items"]!.AsArray().Single()!;
        Assert.Equal(("docs", "project"), ((string?)problem["name"], (string?)problem["scope"]));
    }

    private void FromCli(string id, string request) =>
        Do(new JsonObject { ["kind"] = "send", ["text"] = $$"""raw {"type":"control_request","request_id":"{{id}}","request":{{request}} }""" }.ToJsonString());

    private void CallConsult(string id) =>
        FromCli(id, """{"subtype":"mcp_message","server_name":"visual-studio","message":{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"consult","arguments":{"question":"Why?"}}}}""");

    private void CallTool(string id, string tool) =>
        FromCli(id, $$$"""{"subtype":"mcp_message","server_name":"visual-studio","message":{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"{{{tool}}}","arguments":{} } } }""");

    [Fact]
    public void ToolsAreOfferedOnlyWhenTheViewGivesThem()
    {
        Do("""{"kind":"start"}""");
        Assert.Null(Request("initialize")["sdkMcpServers"]);
        CallTool("t1", "quick");
        var refused = Echo("control_response")["response"]!;
        Assert.Contains("Unknown tool", refused.ToJsonString());
        chat.Tools = [new Tool("quick", "", (_, _) => Task.FromResult(new ToolResult("ok")))];
        Do("""{"kind":"start"}""");
        Assert.Equal("visual-studio", (string?)Request("initialize")["sdkMcpServers"]!.AsArray().Single());
        CallTool("t2", "quick");
        Assert.Contains("\"text\":\"ok\"", Echo("control_response")["response"]!.ToJsonString());
    }

    [Fact]
    public void AConsultMessageCarriesAHiddenRequestThatStartsTheOtherAi()
    {
        const string id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        var standIn = new ConsultTests.StandIn();
        chat.Tools = [new Tool("quick", "", (_, _) => Task.FromResult(new ToolResult("ok")))];
        chat.Consult.Advisers = () => [standIn];
        Do("""{"kind":"start"}""");
        CallTool("t1", "consult");
        Assert.Contains("Unknown tool", Echo("control_response")["response"]!.ToJsonString());
        Do("""{"kind":"setConsult","consult":{"on":true}}""");
        Assert.Equal("notifications/tools/list_changed", (string?)Request("mcp_message")["message"]!["method"]);
        Do($$"""{"kind":"send","id":"{{id}}","text":"Is it right?","images":[{"mediaType":"image/png","data":"AAAA"}],"consult":{"action":"review","provider":"stand-in"} }""");
        var text = (string?)Echo("user")["message"]!["content"]!.AsArray().Last()!["text"];
        Assert.StartsWith("Is it right?\n\n<consult_request id=\"", text!.ReplaceLineEndings("\n"));
        var slip = text.Split('"')[1];
        FromCli("t2", $$$"""{"subtype":"mcp_message","server_name":"visual-studio","message":{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"consult","arguments":{"request":"{{{slip}}}","question":"Why?"} } } }""");
        var started = Next(m => (string?)m["kind"] == "consultStarted");
        Assert.Equal(("Why?", 1), ((string?)started["question"], (int?)started["pictures"]));
        Assert.Equal("done", (string?)Next(m => (string?)m["kind"] == "consultEnded")["state"]);
        Assert.Contains("fine", Echo("control_response")["response"]!.ToJsonString());
        Do("""{"kind":"setConsult","consult":{"on":true,"self":true,"choice":{"provider":"stand-in"}}}""");
        CallConsult("t3");
        var card = Next(m => (string?)m["event"]?["request"]?["tool_name"] == "mcp__visual-studio__consult")["event"]!;
        Do($$"""{"kind":"answer","id":"{{(string?)card["request_id"]}}","allow":true,"always":true}""");
        Next(m => (string?)m["kind"] == "consultEnded");
        CallConsult("t4");
        Assert.Equal(3, (int?)Next(m => (string?)m["kind"] == "consultEnded")["number"]);
        FromCli("p9", """{"subtype":"can_use_tool","tool_name":"ExitPlanMode","input":{"plan":"1. Do it"}}""");
        Next(m => (string?)m["event"]?["request_id"] == "p9");
        Do("""{"kind":"answer","id":"p9","allow":false,"message":"First another view.","consult":{"action":"plan","provider":"stand-in"}}""");
        var no = Echo("control_response")["response"]!.ToJsonString();
        Assert.Contains("First another view.", no);
        Assert.Contains("consult_request id=", no);
        Do("""{"kind":"advisers"}""");
        Assert.Equal("claude", (string?)Next(m => (string?)m["kind"] == "advisers")["items"]![0]!["id"]);
    }

    [Fact]
    public void FilesAreSavedBeforeClaudeReadsThem()
    {
        Do("""{"kind":"start"}""");
        Assert.Null(Request("initialize")["hooks"]);
        var file = Path.Combine(root, "fake.js");
        var asked = new BlockingCollection<(bool Named, bool Other)>();
        chat.SaveFiles = (wanted, _) =>
        {
            asked.Add((wanted(file), wanted(Path.Combine(root, "claude.cmd"))));
            return Task.FromResult<string?>(null);
        };
        string Hook(string tool, string field, string value) => new JsonObject { ["subtype"] = "hook_callback", ["callback_id"] = "save", ["input"] = new JsonObject { ["cwd"] = root, ["tool_name"] = tool, ["tool_input"] = new JsonObject { [field] = value } } }.ToJsonString().Replace("\\u0022", "\\\"");
        Do("""{"kind":"start"}""");
        Assert.Equal("save", (string?)Request("initialize")["hooks"]!["PreToolUse"]![0]!["hookCallbackIds"]![0]);
        FromCli("h1", Hook("Read", "file_path", file));
        Assert.Equal("h1", (string?)Echo("control_response")["response"]!["request_id"]);
        Assert.Equal((true, false), asked.Take());
        FromCli("h2", Hook("Bash", "command", "npm test"));
        Echo("control_response");
        Assert.Empty(asked);
        Do("""{"kind":"setSaveAll","on":true}""");
        FromCli("h3", Hook("Bash", "command", "npm test"));
        Echo("control_response");
        Assert.Equal((true, true), asked.Take());
    }

    [Fact]
    public void AChatHearsThatAnotherOneChangesTheFile()
    {
        BlockingCollection<JsonNode> heard = [];
        using var other = new ChatController(m => heard.Add(JsonNode.Parse(m)!), () => Path.Combine(root, "claude.cmd"), new SessionStore(root)) { Folder = root, Name = "Fix the total" };
        Do("{\"kind\":\"start\"}");
        other.Handle(JsonElement.Parse("{\"kind\":\"start\"}"));
        void Raw(ChatController to, string line) => to.Handle(JsonElement.Parse(new JsonObject { ["kind"] = "send", ["text"] = "raw " + line }.ToJsonString()));
        void Edits(ChatController by, string tool, string path) => Raw(by, $$$"""{"type":"control_request","request_id":"h","request":{"subtype":"hook_callback","callback_id":"save","input":{"cwd":{{{JsonSerializer.Serialize(root)}}},"tool_name":"Write","tool_use_id":"{{{tool}}}","tool_input":{"file_path":"{{{path}}}"} } } }""");
        string? Warned(string tool)
        {
            Edits(chat, tool, "NEW.cs");
            Raw(chat, $$"""{"type":"end-{{tool}}"}""");
            JsonNode? warning = null;
            Next(m =>
            {
                if ((string?)m["kind"] == "sameFile") warning = m;
                return (string?)m["event"]?["type"] == "end-" + tool;
            });
            if (warning != null) Assert.Equal((tool, "NEW.cs"), ((string?)warning["tool"], Path.GetFileName((string?)warning["path"])));
            return (string?)warning?["chat"];
        }
        void OtherIs(string type)
        {
            Raw(other, $$"""{"type":"{{type}}"}""");
            JsonNode? next;
            do Assert.True(heard.TryTake(out next, TimeSpan.FromSeconds(15)));
            while ((string?)next!["event"]?["type"] != type);
        }

        Assert.Null(Warned("t1"));
        Edits(other, "o1", "sub/../new.cs");
        OtherIs("status");
        Assert.Equal("Fix the total", Warned("t2"));
        OtherIs("result");
        Assert.Null(Warned("t3"));
        Edits(other, "o2", "new.cs");
        OtherIs("status");
        Assert.Equal("Fix the total", Warned("t4"));
        other.Stop();
        Assert.Null(Warned("t5"));
    }

    [Fact]
    public void AWaitingToolDoesNotHoldUpTheReplyAndEndsWithTheRun()
    {
        var begun = new BlockingCollection<bool>();
        var ended = new BlockingCollection<bool>();
        chat.Tools =
        [
            new Tool("slow", "", async (_, cancel) =>
            {
                begun.Add(true);
                try
                {
                    await Task.Delay(Timeout.Infinite, cancel);
                }
                finally
                {
                    ended.Add(true);
                }
                return new ToolResult("too late");
            }) { WithoutAsking = true },
        ];
        Do("""{"kind":"start"}""");
        FromCli("p1", """{"subtype":"can_use_tool","tool_name":"mcp__visual-studio__slow","mcp_server":{"name":"visual-studio","source":"sdk"},"input":{}}""");
        Assert.Equal("allow", (string?)Echo("control_response")["response"]!["response"]!["behavior"]);
        CallTool("t1", "slow");
        Assert.True(begun.TryTake(out _, TimeSpan.FromSeconds(10)));
        Do("""{"kind":"send","text":"ask"}""");
        Next(m => (string?)m["event"]?["type"] == "control_request" && (string?)m["event"]!["request_id"] == "p1");
        Do("""{"kind":"send","text":"raw {\"type\":\"control_cancel_request\",\"request_id\":\"t1\"}"}""");
        Assert.True(ended.TryTake(out _, TimeSpan.FromSeconds(10)));
        CallTool("t2", "slow");
        Assert.True(begun.TryTake(out _, TimeSpan.FromSeconds(10)));
        Do("""{"kind":"send","text":"crash"}""");
        Assert.Equal(2, (int?)Next(m => (string?)m["kind"] == "exit")["code"]);
        Assert.True(ended.TryTake(out _, TimeSpan.FromSeconds(10)));
        Do("""{"kind":"start"}""");
        CallTool("t3", "slow");
        Assert.True(begun.TryTake(out _, TimeSpan.FromSeconds(10)));
        chat.Stop();
        Assert.True(ended.TryTake(out _, TimeSpan.FromSeconds(10)));
        Assert.DoesNotContain(messages, m => m.ToJsonString().Contains("too late"));
    }

    [Fact]
    public void KnowsWhichSessionIsOpen()
    {
        const string first = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f", second = "4f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        Assert.Null(chat.Session);
        Do($$"""{"kind":"start","resume":"{{first}}"}""");
        Assert.Equal(first, chat.Session);
        Do("""{"kind":"start"}""");
        Assert.Null(chat.Session);
        Do("""{"kind":"send","text":"init"}""");
        Next(m => (string?)m["event"]?["subtype"] == "init");
        Assert.Equal(second, chat.Session);
        chat.Stop();
        Assert.Null(chat.Session);
    }

    [Fact]
    public async Task AnswersAboutAnEarlierFolderAreDropped()
    {
        var folder = "first";
        using var moved = new ManualResetEventSlim();
        var posted = new BlockingCollection<string>();
        var work = new BackgroundWork(() => folder, posted.Add);
        var late = work.Run(from => moved.Wait(TimeSpan.FromSeconds(10)) ? from : null);
        folder = "second";
        moved.Set();
        await late.WaitAsync(TimeSpan.FromSeconds(10));
        await work.Run(from => from).WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Equal(["second"], posted);
    }

    private const string LongSession = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";

    private static string Name(int i) => $"00000000-0000-4000-8000-{i:D12}";

    private void WriteLongSession()
    {
        var project = Directory.CreateDirectory(Path.Combine(root, "projects", SessionStore.EncodeFolder(root))).FullName;
        var text = new string('x', 2000);
        var lines = Enumerable.Range(0, 20_000).Select(i => $$"""{"type":"user","uuid":"{{Name(i)}}","parentUuid":{{(i == 0 ? "null" : $"\"{Name(i - 1)}\"")}},"text":"{{text}}"}""");
        File.WriteAllLines(Path.Combine(project, LongSession + ".jsonl"), lines);
    }

    [Fact]
    public void AFolderChangeDuringTheLookupStartsNothing()
    {
        WriteLongSession();
        Do($$"""{"kind":"start","resume":"{{LongSession}}","rewindTo":"{{Name(19_999)}}"}""");
        chat.Folder = Directory.CreateDirectory(Path.Combine(root, "untrusted")).FullName;
        Assert.False(messages.TryTake(out var message, TimeSpan.FromSeconds(3)), message?.ToJsonString());
        chat.Folder = root;
        Do("""{"kind":"start"}""");
        Next(m => (string?)m["event"]?["type"] == "args");
    }

    [Fact]
    public void ARewindIsLookedUpWithoutHoldingUpTheCaller()
    {
        WriteLongSession();
        var clock = System.Diagnostics.Stopwatch.StartNew();
        Do($$"""{"kind":"start","resume":"{{LongSession}}","rewindTo":"{{Name(19_999)}}"}""");
        Do("""{"kind":"send","id":"5f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f","text":"right after"}""");
        Assert.True(clock.ElapsedMilliseconds < 100, $"{clock.ElapsedMilliseconds} ms");
        Assert.Contains(Name(19_998), Next(m => (string?)m["event"]?["type"] == "args").ToJsonString());
        Assert.Contains("right after", Echo("user").ToJsonString());
    }

    [Fact]
    public void AStopDuringTheLookupStartsNothing()
    {
        const string id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        Do($$"""{"kind":"start","resume":"{{id}}","rewindTo":"gone"}""");
        chat.Stop();
        Do("""{"kind":"start","model":"opus"}""");
        Assert.Contains("opus", Next(m => (string?)m["event"]?["type"] == "args").ToJsonString());
        Assert.DoesNotContain(messages, m => (string?)m["kind"] == "exit");
    }

    [Fact]
    public void TheHistoryIsAlwaysAnswered()
    {
        const string id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        var project = Directory.CreateDirectory(Path.Combine(root, "projects", SessionStore.EncodeFolder(root))).FullName;
        using var locked = new FileStream(Path.Combine(project, id + ".jsonl"), FileMode.Create, FileAccess.Write, FileShare.None);
        Do($$"""{"kind":"history","id":"{{id}}"}""");
        Assert.Empty(Next(m => (string?)m["kind"] == "history")["records"]!.AsArray());
    }

    [Fact]
    public void SessionActionsReportEachSessionAndSpareTheOpenOne()
    {
        const string open = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f", other = "4f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
        var project = Directory.CreateDirectory(Path.Combine(root, "projects", SessionStore.EncodeFolder(root))).FullName;
        foreach (var id in new[] { open, other }) File.WriteAllText(Path.Combine(project, id + ".jsonl"), "{\"type\":\"ai-title\",\"aiTitle\":\"T\"}\n");
        Do($$"""{"kind":"start","resume":"{{open}}"}""");
        Do("""{"kind":"listSessions"}""");
        var versions = Next(m => (string?)m["kind"] == "sessions")["items"]!.AsArray().ToDictionary(i => (string)i!["id"]!, i => (string)i!["version"]!);
        Do($$"""{"kind":"sessionAction","action":"rename","title":"New","items":[{"id":"{{open}}"}]}""");
        Assert.Equal("New", (string?)Request("rename_session")["title"]);
        Do($$"""{"kind":"sessionAction","action":"delete","items":[{"id":"{{open}}","version":"{{versions[open]}}"},{"id":"{{other}}","version":"{{versions[other]}}"}]}""");
        var done = Next(m => (string?)m["kind"] == "sessionDone" && (string?)m["action"] == "delete");
        Assert.Equal(other, (string?)done["done"]!.AsArray().Single());
        Assert.Contains("open in a chat", (string?)done["failed"]!.AsArray().Single()!["text"]);
        Assert.True(File.Exists(Path.Combine(project, open + ".jsonl")));
        Assert.False(File.Exists(Path.Combine(project, other + ".jsonl")));
    }

    [Theory]
    [InlineData("true", true)]
    [InlineData("false", false)]
    public void UltracodeIsSwitchedForTheSession(string on, bool expected)
    {
        Do("""{"kind":"start"}""");
        Do($$"""{"kind":"setUltracode","on":{{on}}}""");
        var applied = Next(m => m["event"]?["message"]?["request"]?["settings"]?["ultracode"] != null);
        Assert.Equal("apply_flag_settings", (string?)applied["event"]!["message"]!["request"]!["subtype"]);
        Assert.Equal(expected, (bool?)applied["event"]!["message"]!["request"]!["settings"]!["ultracode"]);
    }

    [Theory]
    [InlineData("""{"kind":"usage"}""", true)]
    [InlineData("""{"kind":"usage","full":true}""", false)]
    public void UsageScansTranscriptsOnlyWhenAsked(string ask, bool skips)
    {
        Do("""{"kind":"start"}""");
        Do(ask);
        var asked = Next(m => (string?)m["event"]?["message"]?["request"]?["subtype"] == "get_usage");
        Assert.Equal(skips, (bool?)asked["event"]!["message"]!["request"]!["skip_behaviors"] == true);
    }

    [Theory]
    [InlineData("""{"kind":"start","switchOnFlag":true}""", true)]
    [InlineData("""{"kind":"start","switchOnFlag":false}""", false)]
    public void StartAppliesTheFlaggedMessageSetting(string start, bool expected)
    {
        Do(start);
        var applied = Next(m => (string?)m["event"]?["message"]?["request"]?["subtype"] == "apply_flag_settings");
        Assert.Equal(expected, (bool?)applied["event"]!["message"]!["request"]!["settings"]!["switchModelsOnFlag"]);
    }

    [Fact]
    public void StartAsksForTheFilesThatCommandsChange()
    {
        Do("""{"kind":"start"}""");
        Next(m => (bool?)m["event"]?["message"]?["request"]?["settings"]?["bashEditDiffEnabled"] == true);
    }

    [Fact]
    public void ReportsACrashOnceAndCanStartAgain()
    {
        Do("""{"kind":"start"}""");
        Do("""{"kind":"send","text":"crash"}""");
        Assert.Equal("boom", (string?)Next(m => (string?)m["kind"] == "exit")["error"]);
        Do("""{"kind":"start"}""");
        Next(m => (string?)m["event"]?["type"] == "args");
        Assert.DoesNotContain(messages, m => (string?)m["kind"] == "exit");
    }

    [Fact]
    public async Task ReleaseEndsTheProcessWithoutReportingAnExit()
    {
        Assert.True(await chat.Release(TimeSpan.FromSeconds(1)));
        Do("""{"kind":"start"}""");
        Next(m => (string?)m["event"]?["type"] == "args");
        Assert.True(await chat.Release(TimeSpan.FromSeconds(10)));
        Assert.DoesNotContain(messages, m => (string?)m["kind"] == "exit");
    }

    [Fact]
    public void RejectsBadValuesAndUnknownCommands()
    {
        Assert.True(Do("""{"kind":"start","model":"x & calc"}"""));
        Assert.Equal("error", (string?)Next(_ => true)["kind"]);
        Assert.False(Do("""{"kind":"deleteEverything"}"""));
        Assert.False(Do("[]"));
    }

    [Fact]
    public void FindsTheFilesOfAReplyInsideTheFolderOnly()
    {
        foreach (var file in new[] { "Shop/src/Order.cs", "Shop/src/Tax.cs", "Shop/lib/Tax.cs", "Shop/bin/Shop.dll", "Secret.cs" })
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.Combine(root, file))!);
            File.WriteAllText(Path.Combine(root, file), "");
        }
        var shop = Path.Combine(root, "Shop");
        var full = Path.Combine(shop, "src", "Order.cs");
        var secret = Path.Combine(root, "Secret.cs");
        var found = new ProjectFiles().Locate(shop, [@"src\Tax.cs", "order.cs", "Tax.cs", "Shop.dll", "bin/Shop.dll", full, secret, "../Secret.cs", "Secret.cs", "rder.cs", "src", "//server/share/Order.cs"]);
        Assert.Equal(new Dictionary<string, string> { [@"src\Tax.cs"] = @"src\Tax.cs", ["order.cs"] = "src/Order.cs", ["bin/Shop.dll"] = "bin/Shop.dll", [full] = full }, found);
    }

    [Fact]
    public void FindsFilesAndResolvesOnlyLocalOnes()
    {
        Directory.CreateDirectory(Path.Combine(root, "src"));
        Directory.CreateDirectory(Path.Combine(root, "bin"));
        File.WriteAllText(Path.Combine(root, "src", "Order.cs"), "");
        File.WriteAllText(Path.Combine(root, "bin", "Order.dll"), "");
        Assert.Equal(["src/Order.cs"], new ProjectFiles().Find(root, "order"));
        Assert.Equal(Path.Combine(root, "src", "Order.cs"), ProjectFiles.Resolve(root, "src/Order.cs"));
        Assert.Null(ProjectFiles.Resolve(root, "src/Missing.cs"));
        Assert.Null(ProjectFiles.Resolve(root, @"\\server\share\file.txt"));
        Assert.Null(ProjectFiles.Resolve(root, "//server/share/file.txt"));
    }
}
