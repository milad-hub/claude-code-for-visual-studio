using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class CommandTests : IDisposable
{
    private const string Id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
    private const string FakeScript = """
        const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
        const args = process.argv.slice(2);
        if (args[0] === '-p') {
          require('readline').createInterface({ input: process.stdin }).on('line', (line) => out({ type: 'echo', message: JSON.parse(line) }));
        } else {
          const input = args.includes('-') || args.includes('--values-stdin') ? require('fs').readFileSync(0, 'utf8') : '';
          require('fs').appendFileSync(__dirname + '/runs.txt', args.join(' ') + '|' + input + '\n');
          if (args.includes('broken')) { console.error('It is broken.'); process.exit(1); }
          if (args.includes('configure') && args.includes('--json')) out({ schema: {}, inputs: {} });
          else if (args.includes('--available')) out({ available: [{ pluginId: 'tea@team', name: 'tea' }] });
          else if (args.includes('--json')) out([{ id: 'one@team', name: 'team' }]);
        }
        """;

    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly string outside = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly BlockingCollection<JsonNode> messages = [];
    private readonly ChatController chat;

    public CommandTests()
    {
        File.WriteAllText(Path.Combine(root, "claude.cmd"), "@echo off\r\nnode \"%~dp0fake.js\" %*\r\n");
        File.WriteAllText(Path.Combine(root, "fake.js"), FakeScript);
        chat = new ChatController(m => messages.Add(JsonNode.Parse(m)!), () => Path.Combine(root, "claude.cmd"), new SessionStore(root), new ClaudeSettings(root)) { Folder = root };
    }

    private string Project => Directory.CreateDirectory(Path.Combine(root, "projects", SessionStore.EncodeFolder(root))).FullName;

    public void Dispose()
    {
        chat.Dispose();
        Directory.Delete(outside, true);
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

    private void Do(string json) => Assert.True(chat.Handle(JsonElement.Parse(json)));

    private JsonNode Next(Func<JsonNode, bool> match)
    {
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        while (true)
        {
            var message = messages.Take(limit.Token);
            if (match(message)) return message;
        }
    }

    private JsonNode Next(string kind) => Next(m => (string?)m["kind"] == kind);

    [Fact]
    public void EveryButtonSendsItsOwnRequest()
    {
        Do("""{"kind":"start"}""");
        foreach (var (command, request) in new[]
        {
            ("""{"kind":"setModel","value":"default"}""", """{"subtype":"set_model","model":null}"""),
            ("""{"kind":"setModel","value":"opus"}""", """{"subtype":"set_model","model":"opus"}"""),
            ("""{"kind":"setEffort","value":"high"}""", """{"subtype":"apply_flag_settings","settings":{"effortLevel":"high"}}"""),
            ("""{"kind":"setMode","value":"plan"}""", """{"subtype":"set_permission_mode","mode":"plan"}"""),
            ("""{"kind":"setFastMode","on":true}""", """{"subtype":"apply_flag_settings","settings":{"fastMode":true}}"""),
            ("""{"kind":"remoteOn"}""", """{"subtype":"remote_control","enabled":true}"""),
            ("""{"kind":"remoteOff"}""", """{"subtype":"remote_control","enabled":false}"""),
            ("""{"kind":"setSwitchOnFlag","on":true}""", """{"subtype":"apply_flag_settings","settings":{"switchModelsOnFlag":true}}"""),
            ("""{"kind":"setOutputStyle","value":"Terse"}""", """{"subtype":"update_settings","source":"localSettings","settings":{"outputStyle":"Terse"}}"""),
            ("""{"kind":"context"}""", """{"subtype":"get_context_usage"}"""),
            ("""{"kind":"panel","name":"get_status"}""", """{"subtype":"get_status"}"""),
            ("""{"kind":"mcpReconnect","name":"docs"}""", """{"subtype":"mcp_reconnect","serverName":"docs"}"""),
            ("""{"kind":"mcpToggle","name":"docs","on":true}""", """{"subtype":"mcp_toggle","serverName":"docs","enabled":true}"""),
            ("""{"kind":"taskOutput","id":"b1"}""", """{"subtype":"get_task_output","task_id":"b1"}"""),
            ("""{"kind":"stopTask","id":"b1"}""", """{"subtype":"stop_task","task_id":"b1"}"""),
            ("""{"kind":"moveToBackground","id":"t1"}""", """{"subtype":"background_tasks","tool_use_id":"t1"}"""),
            ($$"""{"kind":"rewindPreview","id":"{{Id}}"}""", $$"""{"subtype":"rewind_files","user_message_id":"{{Id}}","dry_run":true}"""),
            ($$"""{"kind":"rewindFiles","id":"{{Id}}"}""", $$"""{"subtype":"rewind_files","user_message_id":"{{Id}}","dry_run":false}"""),
        })
        {
            Do(command);
            var kind = JsonNode.Parse(command)!;
            var name = (string)(kind["name"] is { } panel && (string?)kind["kind"] == "panel" ? panel : kind["kind"])!;
            var sent = Next(m => ((string?)m["event"]?["message"]?["request_id"])?.StartsWith(name + "-", StringComparison.Ordinal) == true)["event"]!["message"]!["request"]!;
            Assert.Equal(request, sent.ToJsonString());
        }
    }

    [Theory]
    [InlineData("""{"kind":"addMcp","request":3,"name":"docs","scope":"local","transport":"stdio","target":"npx docs","extra":"KEY=secret"}""", "mcp add-json --scope local docs -|", "mcp_status")]
    [InlineData("""{"kind":"removeMcp","request":3,"name":"docs","scope":"user"}""", "mcp remove --scope user docs|", "mcp_status")]
    [InlineData("""{"kind":"pluginChange","request":3,"action":"install","name":"tea@team","scope":"user"}""", "plugin install --scope user tea@team|", "plugins")]
    [InlineData("""{"kind":"setPluginOptions","request":3,"name":"tea@team","values":{"key":"v"}}""", """plugin configure tea@team --values-stdin|{"key":"v"}""", "plugins")]
    public void ChangesRunTheCliAndAnswerTheirRequest(string command, string run, string panel)
    {
        Do(command);
        var saved = Next("saved");
        Assert.Equal((3, panel, null), ((int)saved["request"]!, (string?)saved["panel"], (string?)saved["error"]));
        var line = File.ReadAllLines(Path.Combine(root, "runs.txt")).Single();
        Assert.StartsWith(run, line);
        Assert.DoesNotContain("secret", line.Split('|')[0]);
    }

    [Fact]
    public void AFailedChangeSaysWhy()
    {
        Do("""{"kind":"removeMcp","request":4,"name":"broken","scope":"user"}""");
        Assert.Contains("It is broken.", (string?)Next("saved")["error"]);
        Do("""{"kind":"pluginChange","request":5,"action":"install","name":"a & b","scope":"user"}""");
        Assert.Contains("Unexpected value", (string?)Next("saved")["error"]);
        chat.Folder = null;
        Do("""{"kind":"setSkill","request":6,"name":"deploy","value":"off"}""");
        Assert.Contains("Open a folder first", (string?)Next("saved")["error"]);
    }

    [Fact]
    public void ThePluginWindowGetsItsLists()
    {
        Do("""{"kind":"plugins"}""");
        var list = Next("plugins");
        Assert.Equal(("one@team", "team"), ((string?)list["items"]![0]!["id"], (string?)list["markets"]![0]!["name"]));
        Do("""{"kind":"pluginSearch","query":"tea"}""");
        Assert.Equal(1, (int)Next("pluginResults")["total"]!);
        Do("""{"kind":"pluginOptions","name":"tea@team"}""");
        Assert.Equal("tea@team", (string?)Next("pluginOptions")["name"]);
        Do("""{"kind":"pluginOptions","name":"--bad"}""");
        Assert.Contains("Unexpected value", (string?)Next("error")["text"]);
    }

    [Fact]
    public void RulesHooksStylesAndMemoryAreWrittenToTheirFiles()
    {
        JsonNode Local() => JsonNode.Parse(File.ReadAllText(Path.Combine(root, ".claude", "settings.local.json")))!;
        void Saved(string command)
        {
            Do(command);
            Assert.Null((string?)Next("saved")["error"]);
        }
        Saved("""{"kind":"addRule","source":"localSettings","behavior":"allow","rule":" Bash(npm test) "}""");
        Assert.Equal("""["Bash(npm test)"]""", Local()["permissions"]!["allow"]!.ToJsonString());
        Saved("""{"kind":"removeRule","source":"localSettings","behavior":"allow","rule":"Bash(npm test)"}""");
        Assert.DoesNotContain("npm test", File.ReadAllText(Path.Combine(root, ".claude", "settings.local.json")));
        Saved("""{"kind":"saveHook","source":"localSettings","event":"PostToolUse","matcher":" Edit ","hook":{"type":"command","command":"a"}}""");
        Assert.Equal("Edit", (string?)Local()["hooks"]!["PostToolUse"]![0]!["matcher"]);
        Saved("""{"kind":"removeHook","source":"localSettings","event":"PostToolUse","matcher":"Edit","hook":{"type":"command","command":"a"}}""");
        Assert.DoesNotContain("PostToolUse", File.ReadAllText(Path.Combine(root, ".claude", "settings.local.json")));
        Saved("""{"kind":"addStyle","name":"Terse","description":"Short","instructions":"Be short.","keepCoding":true,"project":true}""");
        Assert.Contains("Be short.", File.ReadAllText(Assert.Single(Directory.GetFiles(Path.Combine(root, ".claude", "output-styles")))));
        Assert.Equal("Terse", (string?)Local()["outputStyle"]);
        Saved("""{"kind":"setAutoMemory","on":false}""");
        Assert.Contains("false", File.ReadAllText(Path.Combine(root, "settings.json")));
        Saved("""{"kind":"setRemoteAlways","on":true}""");
        Assert.Contains("\"remoteControlAtStartup\": true", File.ReadAllText(Path.Combine(root, "settings.json")));
    }

    [Fact]
    public void ASessionCanBeNamedExportedAndImported()
    {
        var file = Path.Combine(Project, Id + ".jsonl");
        File.WriteAllText(file, $$$"""{"type":"user","sessionId":"{{{Id}}}","uuid":"a","message":{"content":"Hi"}}""" + "\n{\"type\":\"ai-title\",\"aiTitle\":\"Tea\"}\n");
        Do($$"""{"kind":"title","id":"{{Id}}"}""");
        Assert.Equal("Tea", (string?)Next("title")["title"]);
        Do($$"""{"kind":"changes","id":"{{Id}}"}""");
        Assert.Empty(Next("changes")["items"]!.AsArray());
        Do($$"""{"kind":"turnChanges","id":"{{Id}}","prompt":"a"}""");
        Assert.Empty(Next("turnChanges")["items"]!.AsArray());
        Assert.Equal(file, chat.SessionFile(Id, false));

        var copy = Path.Combine(outside, Id + ".jsonl");
        chat.Export(Id, false, copy);
        Assert.Equal(Id, (string?)Next("sessionDone")["done"]![0]);
        File.Delete(file);
        chat.Import([copy, Path.Combine(outside, "notes.jsonl")]);
        var done = Next("sessionDone");
        Assert.Equal((Id, "notes.jsonl"), ((string?)done["done"]!.AsArray().Single(), (string?)done["failed"]!.AsArray().Single()!["id"]));
        Assert.True(File.Exists(file));
        Assert.Null(chat.SessionFile("../secret", false));
        Assert.NotNull(Next("error")["text"]);
    }
}
