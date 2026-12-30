using System.Net;
using System.Text;
using System.Text.Json;
using ClaudeCode.Core;
using Xunit;

public sealed class AdviserTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;

    public void Dispose()
    {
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

    private const string Modes = """{ id: 'mode', category: 'mode', type: 'select', currentValue: 'build', options: [{ value: 'build', name: 'Build' }, { value: 'https://x#plan', name: 'Plan' }] }""";

    private AcpAdviser Agent(string opened, string more = "", bool guarded = false)
    {
        File.WriteAllText(Path.Combine(root, "agent.js"), $$"""
            const out = (o) => console.log(JSON.stringify({ jsonrpc: '2.0', ...o }));
            const calls = [];
            const efforts = { small: ['low'], big: ['low', 'x!', 'max'] };
            const options = (model) => [
              {{Modes}},
              { id: 'model', category: 'model', type: 'select', currentValue: model, options: [{ group: 'a', name: 'A', options: [{ value: 'small', name: 'Small' }, { value: 'big', name: 'Big' }] }] },
              { id: 'effort', category: 'thought_level', type: 'select', options: ['default', ...efforts[model]].map((value) => ({ value, name: value })) },
            ];
            let prompt;
            require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
              const { id, method, params, result, error } = JSON.parse(line);
              if (method) calls.push([method, params.modeId ?? params.modelId ?? params.value].filter(Boolean).join(' '));
              if (method === 'initialize') out({ id, result: { protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: process.env.OWN_EYES === 'yes' } } } });
              if (method === 'session/new') out({ id, {{opened}} });
              if (method === 'session/set_config_option') out({ id, result: { configOptions: params.configId === 'model' ? options(params.value) : undefined } });
              if (method === 'session/set_mode' || method === 'session/set_model') out({ id, result: {} });
              if (method === 'session/prompt') {
                prompt = id;
                {{more}}
                out({ method: 'session/update', params: { update: { sessionUpdate: 'tool_call', toolCallId: 't', title: 'read', kind: 'read' } } });
                out({ method: 'session/update', params: { update: { sessionUpdate: 'tool_call_update', toolCallId: 't', title: 'read', locations: [{ path: 'a.cs' }] } } });
                out({ id: 'p1', method: 'session/request_permission', params: { options: [{ optionId: 'yes', kind: 'allow_once' }, { optionId: 'no', kind: 'reject_once' }] } });
                out({ id: 'p2', method: 'fs/write_text_file', params: {} });
              }
              if (id === 'p1') calls.push(JSON.stringify(result));
              if (id === 'p2') {
                calls.push(String(error.code));
                out({ method: 'session/update', params: { update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: calls.join('|') + '|' + process.env.OWN_TEST } } } });
                out({ id: prompt, result: { stopReason: 'end_turn' } });
              }
            });
            """);
        File.WriteAllText(Path.Combine(root, "agent.cmd"), "@node \"%~dp0agent.js\" %*\r\n");
        return new AcpAdviser("agent", "Agent", "acp", () => Path.Combine(root, "agent.cmd")) { Guarded = guarded, Variables = { ["OWN_TEST"] = "set" } };
    }

    private async Task<(string Answer, string Steps)> Ask(Adviser adviser, string? model = null, string? effort = null, CancellationToken cancel = default)
    {
        var steps = new List<string>();
        var answer = await adviser.AskAsync(new AdviserQuestion("What?\nReally é", root) { Model = model, Effort = effort }, steps.Add, _ => { }, cancel)
            .WaitAsync(TimeSpan.FromSeconds(20));
        return (answer, string.Join('|', steps));
    }

    [Fact]
    public async Task AnAcpAgentRunsInItsReadingModeAndGetsNoPermission()
    {
        var (answer, steps) = await Ask(Agent("result: { sessionId: 's', configOptions: options('small') }"), "big", "max");
        Assert.Equal(
            """initialize|session/new|session/set_config_option https://x#plan|session/set_config_option big|session/set_config_option max|session/prompt|{"outcome":{"outcome":"selected","optionId":"no"}}|-32601|set""",
            answer);
        Assert.Equal("read a.cs", steps);
    }

    [Theory]
    [InlineData("yes", "text,image image/png AAAA", "read a.cs")]
    [InlineData("no", "text", "It cannot take pictures, so it was asked without them|read a.cs")]
    public async Task AnAcpAgentGetsPicturesOnlyWhenItTakesThem(string eyes, string sent, string told)
    {
        var agent = Agent("result: { sessionId: 's' }", "calls.push(params.prompt.map((part) => [part.type, part.mimeType, part.data].filter(Boolean).join(' ')).join());", guarded: true);
        agent.Variables["OWN_EYES"] = eyes;
        var steps = new List<string>();
        var question = new AdviserQuestion("What?", root) { Pictures = [new ImageAttachment("image/png", "AAAA")] };
        var answer = await agent.AskAsync(question, steps.Add, _ => { }, CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(20));
        Assert.Contains($"|{sent}|", answer);
        Assert.Equal(told, string.Join('|', steps));
    }

    [Fact]
    public async Task AServerGetsPicturesInTheFormatOfOpenAi()
    {
        var asked = "";
        await WithServer((_, body) =>
        {
            asked = body;
            return (200, "data: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\n\n");
        }, address => OwnAdvisers.Made(Own("server", address)).AskAsync(
            new AdviserQuestion("What?", root) { Model = "m", Pictures = [new ImageAttachment("image/png", "AAAA")] }, _ => { }, _ => { }, CancellationToken.None));
        Assert.Contains("""[{"type":"text","text":"What?"},{"type":"image_url","image_url":{"url":"data:image/png;base64,AAAA"}}]""", asked);
    }

    [Fact]
    public async Task AnOlderAcpAgentHasModesAndModelsOfItsOwn()
    {
        const string opened = "result: { sessionId: 's', modes: { availableModes: [{ id: 'ask', name: 'Ask' }] }, models: { availableModels: [{ modelId: 'old', name: 'Old' }] } }";
        Assert.StartsWith("initialize|session/new|session/set_mode ask|session/set_model old|session/prompt|", (await Ask(Agent(opened), "old", "high")).Answer);
        var model = Assert.Single(Agent(opened).Models(root));
        Assert.Equal(("old", "Old", 0), (model.Id, model.Name, model.Efforts!.Count));
    }

    [Fact]
    public async Task AnAcpAgentWithoutAReadingModeIsNotAsked()
    {
        const string opened = "result: { sessionId: 's' }";
        Assert.Contains("no read-only mode", (await Assert.ThrowsAsync<IOException>(() => Ask(Agent(opened)))).Message);
        Assert.StartsWith("initialize|session/new|session/prompt|", (await Ask(Agent(opened, guarded: true))).Answer);
        Assert.Contains("does not offer gone", (await Assert.ThrowsAsync<IOException>(() => Ask(Agent(opened, guarded: true), "gone"))).Message);
    }

    [Fact]
    public async Task AnAcpAgentSaysWhyItFailed()
    {
        var signIn = await Assert.ThrowsAsync<IOException>(() => Ask(Agent("error: { code: -32000, message: 'Authentication required' }")));
        Assert.Equal("Sign in to Agent in a terminal first. Authentication required", signIn.Message);
        var gone = await Assert.ThrowsAsync<IOException>(() => Ask(Agent("result: { sessionId: 's' }", "console.error('boom'); process.exit(2);", true)));
        Assert.Equal("boom", gone.Message);
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(1));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Ask(Agent("result: { sessionId: 's' }", "return;", true), cancel: stop.Token));
    }

    [Fact]
    public void AnAcpAgentNamesTheEffortsOfEveryModel()
    {
        var models = Agent("result: { sessionId: 's', configOptions: options('small') }").Models(root);
        Assert.Equal(["small Small low", "big Big low max"], models.Select(model => $"{model.Id} {model.Name} {string.Join(' ', model.Efforts!)}"));
    }

    [Fact]
    public void AnAcpAgentWithManyModelsNamesOnlyTheEffortsOfTheChosenOne()
    {
        var many = Agent("result: { sessionId: 's', configOptions: options('small').map((o) => o.id === 'model' ? { ...o, options: [...o.options[0].options, ...Array.from({ length: 40 }, (_, i) => ({ value: `m${i}`, name: `M ${i}` }))] } : o) }");
        var models = many.Models(root, "small");
        Assert.Equal(42, models.Count);
        Assert.Equal("small low", Assert.Single(models, model => model.Efforts != null) is { } known ? $"{known.Id} {string.Join(' ', known.Efforts!)}" : "");
    }

    [Theory]
    [InlineData("model", "The 'gpt-no-such-model' model is not supported when using Codex with a ChatGPT account.")]
    [InlineData("model", "There's an issue with the selected model (claude-x). It may not exist or you may not have access to it.")]
    [InlineData("model", "{\"error\":{\"message\":\"model 'qwen9' not found\"}}")]
    [InlineData("model", "The server answered 404. [{\"error\":{\"message\":\"model x is not found\"}}]")]
    [InlineData("model", "It does not offer big now.")]
    [InlineData("effort", "{\"type\":\"error\",\"error\":{\"message\":\"[ReasoningEffortParam] [reasoning.effort] [invalid_enum_value] Invalid value: 'gigantic'.\"},\"status\":400}")]
    [InlineData("signIn", "WARNING: proceeding, even though\nError: Not logged in. Run `codex login` or set CODEX_API_KEY.")]
    [InlineData("signIn", "Gemini API key is missing or not configured.")]
    [InlineData("signIn", "Sign in to Agent in a terminal first. Authentication required")]
    [InlineData("signIn", "The environment variable MY_KEY has no usable key. Set it and start Visual Studio again.")]
    [InlineData("limit", "You've hit your usage limit. Upgrade to Pro or try again at 9 PM.")]
    [InlineData("limit", "exceeded retry limit, last status: 429 Too Many Requests")]
    [InlineData("limit", "You exceeded your current quota, please check your plan and billing details.")]
    [InlineData("long", "This model's maximum context length is 8192 tokens. However, your messages resulted in 9000 tokens.")]
    [InlineData("long", "Prompt is too long")]
    [InlineData("network", "http://localhost:1/v1 cannot be reached. No connection could be made because the target machine actively refused it.")]
    [InlineData("network", "stream disconnected before completion")]
    [InlineData("busy", "API Error: 529 Overloaded")]
    [InlineData("busy", "The server answered 503 Service Unavailable.")]
    [InlineData("picture", "This model does not support images.")]
    [InlineData("picture", "Invalid content type. image_url is only supported by certain models.")]
    [InlineData("other", "Agent offers no read-only mode here, so it was not asked.")]
    [InlineData("other", "It gave no answer.")]
    public void EveryFailureIsUnderstood(string kind, string raw)
    {
        var problem = AdviserProblem.Of("Codex", raw);
        Assert.Equal(kind, problem.Kind);
        Assert.NotEmpty(problem.Text);
        Assert.DoesNotContain("{", problem.Text + problem.Detail);
        Assert.False(problem.Detail.StartsWith('['));
    }

    [Theory]
    [InlineData("{\"message\":\"a\",\"message\":\"b\"} strange")]
    [InlineData("} broken {")]
    [InlineData("{ not json }")]
    [InlineData("", "It stopped without saying why.")]
    public void AStrangeTextIsShownAsItIs(string raw, string? shown = null)
    {
        var problem = AdviserProblem.Of("X", raw);
        Assert.Equal(("other", shown ?? raw), (problem.Kind, problem.Text));
    }

    [Fact]
    public async Task AnAnswerThatWasCutOffSaysSo()
    {
        var answer = await WithServer((_, _) => (200, "data: {\"choices\":[{\"delta\":{\"content\":\"Half\"},\"finish_reason\":\"length\"}]}\n\n"), async address =>
            (await Ask(OwnAdvisers.Made(Own("server", address)), "m")).Answer);
        Assert.Contains("was cut off here", answer);
    }

    private static async Task<T> WithServer<T>(Func<HttpListenerRequest, string, (int Status, string Text)> answer, Func<string, Task<T>> use)
    {
        using var server = new HttpListener();
        var port = Random.Shared.Next(20000, 40000);
        server.Prefixes.Add($"http://127.0.0.1:{port}/");
        server.Start();
        var serving = Task.Run(async () =>
        {
            while (server.IsListening)
            {
                var context = await server.GetContextAsync();
                using var reader = new StreamReader(context.Request.InputStream);
                var (status, text) = answer(context.Request, await reader.ReadToEndAsync());
                context.Response.StatusCode = status;
                await context.Response.OutputStream.WriteAsync(Encoding.UTF8.GetBytes(text));
                context.Response.Close();
            }
        });
        try
        {
            return await use($"http://127.0.0.1:{port}");
        }
        finally
        {
            server.Stop();
            await serving.ContinueWith(_ => { }, TaskScheduler.Default);
        }
    }

    private static OwnAdviser Own(string type, string place, string? key = null) => new() { Id = "own-1", Name = " My AI ", Type = type, Place = place, Key = key };

    [Fact]
    public async Task AnOwnServerIsAskedInTheFormatOfOpenAi()
    {
        var asked = "";
        Environment.SetEnvironmentVariable("OWN_ADVISER_KEY", "abc123");
        var (answer, models) = await WithServer((request, body) =>
        {
            asked += $"{request.HttpMethod} {request.Url!.AbsolutePath} {request.Headers["Authorization"]} {body}\n";
            return (200, request.HttpMethod == "GET"
                ? """{"data":[{"id":"qwen3:8b"},{"id":"bad name & more"}]}"""
                : "data: {\"choices\":[{\"delta\":{\"role\":\"assistant\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"Good \"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"é\"}}]}\n\ndata: [DONE]\n\n");
        }, async address =>
        {
            var server = OwnAdvisers.Made(Own("server", address, "OWN_ADVISER_KEY"));
            Assert.False(server.ReadsFiles);
            return ((await Ask(server)).Answer, server.Models(root));
        });
        Environment.SetEnvironmentVariable("OWN_ADVISER_KEY", null);
        Assert.Equal("Good é", answer);
        Assert.Equal("qwen3:8b", Assert.Single(models).Id);
        Assert.StartsWith("GET /v1/models Bearer abc123 \nPOST /v1/chat/completions Bearer abc123 {\"model\":\"qwen3:8b\"", asked);
        Assert.Contains("\"stream\":true", asked);
    }

    [Theory]
    [InlineData(404, "{\"error\":{\"message\":\"model not found\"}}", "model not found")]
    [InlineData(500, "oops", "The server answered 500")]
    [InlineData(200, "data: {\"error\":\"out of memory\"}\n\n", "out of memory")]
    [InlineData(200, "<html>", "It gave no answer.")]
    [InlineData(302, "", "The server answered 302")]
    public async Task AServerSaysWhyItFailed(int status, string text, string problem)
    {
        var said = await WithServer((_, _) => (status, text), async address =>
            (await Assert.ThrowsAsync<IOException>(() => Ask(OwnAdvisers.Made(Own("server", address)), "m"))).Message);
        Assert.StartsWith(problem, said);
    }

    [Fact]
    public async Task AServerCanBeMissingOrStopped()
    {
        var none = OwnAdvisers.Made(Own("server", "http://127.0.0.1:9/v1", "NOT_SET_ANYWHERE"));
        Assert.Contains("NOT_SET_ANYWHERE", (await Assert.ThrowsAsync<IOException>(() => Ask(none, "m"))).Message);
        Assert.Contains("cannot be reached", (await Assert.ThrowsAsync<IOException>(() => Ask(OwnAdvisers.Made(Own("server", "http://127.0.0.1:9")), "m"))).Message);
        using var stop = new CancellationTokenSource(TimeSpan.FromMilliseconds(400));
        await WithServer((_, _) =>
        {
            Thread.Sleep(1500);
            return (200, "");
        }, async address => await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Ask(OwnAdvisers.Made(Own("server", address)), "m", cancel: stop.Token)));
    }

    [Fact]
    public async Task AnOwnCommandGetsTheQuestionAsText()
    {
        File.WriteAllText(Path.Combine(root, "my ai.js"), """
            let question = '';
            process.stdin.on('data', (part) => question += part).on('end', () => console.log('\x1b[32m' + process.argv.slice(2).join(',') + '\x1b[0m ' + question.trim().toUpperCase()));
            """);
        File.WriteAllText(Path.Combine(root, "my ai.cmd"), "@node \"%~dp0my ai.js\" %*\r\n");
        var command = OwnAdvisers.Made(Own("command", $"\"{Path.Combine(root, "my ai.cmd")}\" run qwen3"));
        Assert.True(command.IsInstalled);
        Assert.Equal("run,qwen3 WHAT?\nREALLY É", (await Ask(command)).Answer.ReplaceLineEndings("\n"));
        Assert.False(OwnAdvisers.Made(Own("command", "no-such-program-here -x")).IsInstalled);
        Assert.IsType<AcpAdviser>(OwnAdvisers.Made(Own("acp", "agent acp")));
    }

    [Theory]
    [InlineData("server", "http://example.com/v1", null)]
    [InlineData("server", "file:///c:/x", null)]
    [InlineData("server", "http://user:pass@localhost/v1", null)]
    [InlineData("server", "http://localhost:1/v1", "sk-real-key")]
    [InlineData("command", " ", null)]
    [InlineData("command", "a\nb", null)]
    [InlineData("other", "x", null)]
    public void WrongEntriesAreRefused(string type, string place, string? key) =>
        Assert.Throws<ArgumentException>(() => OwnAdvisers.Made(Own(type, place, key)));

    [Fact]
    public void OwnEntriesAreSavedAndListedWithTheOthers()
    {
        var file = Path.Combine(root, "own.json");
        var commands = new AdviserCommands(() => null) { Own = new OwnAdvisers(file) };
        string Do(string command) => commands.Answer(JsonElement.Parse(command), root)!;
        var saved = Do("""{"kind":"saveOwnAdvisers","items":[{"id":"own-1","name":" My AI ","type":"server","place":"http://localhost:8080/v1","key":""}]}""");
        Assert.Contains("\"name\":\"My AI\"", saved);
        Assert.Contains("\"own\":{\"type\":\"server\",\"place\":\"http://localhost:8080/v1\",\"key\":null}", saved);
        Assert.DoesNotContain("\"models\"", saved);
        Assert.Contains("\"id\":\"copilot\"", saved);
        Assert.Contains("\"problem\":\"Give it a name", Do("""{"kind":"saveOwnAdvisers","items":[{"id":"own-1","name":"","type":"server","place":"http://localhost:8080/v1"}]}"""));
        Assert.Single(new OwnAdvisers(file).Read());
        Assert.Contains("not found", Do("""{"kind":"tryAdviser","item":{"id":"own-2","name":"x","type":"command","place":"no-such-program-here"}}"""));
        Assert.Contains("must start with https", Do("""{"kind":"tryAdviser","item":{"id":"own-2","name":"x","type":"server","place":"http://example.com"}}"""));
        Assert.StartsWith("""{"kind":"adviserModels","provider":"own-1","problem":""", Do("""{"kind":"adviserModels","provider":"own-1"}"""));
        File.WriteAllText(file, "{broken");
        Assert.Contains("not valid JSON", Do("""{"kind":"saveOwnAdvisers","items":[]}"""));
    }
}
