using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core
{
    public sealed class ToolResult
    {
        private const int MaxEntries = 100;
        private const int MaxText = 20000;

        public ToolResult(string head, IReadOnlyList<string>? entries = null)
        {
            Head = head;
            Entries = entries ?? Array.Empty<string>();
        }

        public string Head { get; }
        public IReadOnlyList<string> Entries { get; }

        public override string ToString()
        {
            if (Head.Length > MaxText) return Head.Substring(0, MaxText) + $"\n{Head.Length - MaxText} more characters and {Entries.Count} more entries were left out.";
            var text = new StringBuilder(Head);
            var shown = 0;
            while (shown < Entries.Count && shown < MaxEntries && text.Length + Entries[shown].Length < MaxText)
            {
                if (text.Length > 0) text.Append('\n');
                text.Append(Entries[shown++]);
            }
            if (shown < Entries.Count) text.Append($"\n{Entries.Count - shown} more entries were left out.");
            return text.ToString();
        }
    }

    public sealed class Tool
    {
        public Tool(string name, string description, Func<JsonObject, CancellationToken, Task<ToolResult>> run)
        {
            Name = name;
            Description = description;
            Run = run;
        }

        public string Name { get; }
        public string Description { get; }
        public Func<JsonObject, CancellationToken, Task<ToolResult>> Run { get; }
        public string Properties { get; set; } = "{}";
        public bool ReadOnly { get; set; }
        public bool WithoutAsking { get; set; }
        public Func<bool>? Offered { get; set; }
        internal bool IsOffered => Offered == null || Offered();
    }

    public sealed class ToolServer : IDisposable
    {
        public const string Name = "visual-studio";
        internal const string Prefix = "mcp__" + Name + "__";
        private const int UnknownMethod = -32601;
        private const int WrongArguments = -32602;
        private readonly IReadOnlyList<Tool> tools;
        private readonly Action<string> send;
        private readonly Func<JsonObject, CancellationToken, Task<string?>>? save;
        private readonly ConcurrentDictionary<string, Call> calls = new ConcurrentDictionary<string, Call>();
        private volatile bool closed;

        public ToolServer(IReadOnlyList<Tool> tools, Action<string> send, Func<JsonObject, CancellationToken, Task<string?>>? save = null)
        {
            this.tools = tools;
            this.send = send;
            this.save = save;
        }

        public TimeSpan SaveLimit { get; set; } = TimeSpan.FromSeconds(10);

        public bool Handle(string id, JsonObject request)
        {
            switch (request["subtype"]?.ToString())
            {
                case "mcp_message" when request["server_name"]?.ToString() == Name && request["message"] is JsonObject message:
                    Receive(id, message);
                    return true;
                case "can_use_tool" when request["input"] is JsonObject input && RunsWithoutAsking(request):
                    send(ClaudeProtocol.Allow(id, input, null));
                    return true;
                case "hook_callback" when save != null && request["callback_id"]?.ToString() == SaveHook.Id && request["input"] is JsonObject about:
                    Run(id, null, async cancel => ClaudeProtocol.HookReply(id, await Refusal(about, cancel).ConfigureAwait(false)));
                    return true;
                default:
                    return false;
            }
        }

        public void Cancel(string id)
        {
            if (calls.TryRemove(id, out var call)) Task.Run(call.Source.Cancel);
        }

        public void Dispose()
        {
            closed = true;
            foreach (var id in calls.Keys) Cancel(id);
        }

        private bool RunsWithoutAsking(JsonObject request) =>
            request["mcp_server"] is JsonObject server && server["source"]?.ToString() == "sdk" && server["name"]?.ToString() == Name
            && tools.Any(t => t.WithoutAsking && t.IsOffered && Prefix + t.Name == request["tool_name"]?.ToString());

        private void Receive(string id, JsonObject message)
        {
            var asked = message["params"] as JsonObject;
            switch (message["method"]?.ToString())
            {
                case "initialize":
                    Answer(id, message, new JsonObject
                    {
                        ["protocolVersion"] = asked?["protocolVersion"]?.DeepClone(),
                        ["capabilities"] = new JsonObject { ["tools"] = new JsonObject { ["listChanged"] = true } },
                        ["serverInfo"] = new JsonObject { ["name"] = Name, ["version"] = "1" },
                    });
                    break;
                case "tools/list":
                    Answer(id, message, new JsonObject { ["tools"] = new JsonArray(tools.Where(t => t.IsOffered).Select(Listed).ToArray()) });
                    break;
                case "tools/call":
                    Start(id, message, asked);
                    break;
                case "notifications/cancelled":
                    var cancelled = asked?["requestId"]?.ToJsonString();
                    foreach (var call in calls.Where(c => c.Value.Inner == cancelled)) Cancel(call.Key);
                    Answer(id, message, new JsonObject());
                    break;
                default:
                    if (message["id"] == null || message["method"]?.ToString() == "ping") Answer(id, message, new JsonObject());
                    else Fail(id, message, UnknownMethod, $"Unknown method: {message["method"]}");
                    break;
            }
        }

        private static JsonNode? Listed(Tool tool) => new JsonObject
        {
            ["name"] = tool.Name,
            ["description"] = tool.Description,
            ["inputSchema"] = new JsonObject { ["type"] = "object", ["properties"] = JsonNode.Parse(tool.Properties) },
            ["annotations"] = new JsonObject { ["readOnlyHint"] = tool.ReadOnly },
            ["_meta"] = new JsonObject { ["anthropic/alwaysLoad"] = true },
        };

        private void Start(string id, JsonObject message, JsonObject? asked)
        {
            var name = asked?["name"]?.ToString();
            var tool = tools.FirstOrDefault(t => t.Name == name && t.IsOffered);
            var arguments = asked?["arguments"] ?? new JsonObject();
            if (tool == null || !(arguments is JsonObject input))
            {
                Fail(id, message, WrongArguments, tool == null ? $"Unknown tool: {name}" : "The arguments must be an object.");
                return;
            }
            Run(id, message["id"]?.ToJsonString(), async cancel =>
            {
                string text;
                var failed = false;
                try
                {
                    text = (await tool.Run(input, cancel).ConfigureAwait(false)).ToString();
                }
                catch (Exception error)
                {
                    text = error.Message;
                    failed = true;
                }
                var result = new JsonObject { ["content"] = new JsonArray(new JsonObject { ["type"] = "text", ["text"] = text }) };
                if (failed) result["isError"] = true;
                return Line(id, message, "result", result);
            });
        }

        private void Run(string id, string? inner, Func<CancellationToken, Task<string>> work)
        {
            var call = new Call(inner);
            calls[id] = call;
            if (closed) Cancel(id);
            Task.Run(async () =>
            {
                var line = await work(call.Source.Token).ConfigureAwait(false);
                if (calls.TryRemove(id, out _) && !closed) send(line);
            });
        }

        private async Task<string?> Refusal(JsonObject about, CancellationToken cancel)
        {
            using (var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel))
            {
                string? problem;
                try
                {
                    var saving = save!(about, limit.Token);
                    var inTime = await Task.WhenAny(saving, Task.Delay(SaveLimit, cancel)).ConfigureAwait(false) == saving;
                    problem = inTime ? await saving.ConfigureAwait(false) : "Visual Studio did not save the file in time. It may be busy or show a question.";
                    limit.Cancel();
                }
                catch (Exception error)
                {
                    problem = error.Message;
                }
                return problem == null ? null : problem + " Ask the user to save it, then try again.";
            }
        }

        private void Answer(string id, JsonObject message, JsonObject result) => Reply(id, message, "result", result);

        private void Fail(string id, JsonObject message, int code, string text) =>
            Reply(id, message, "error", new JsonObject { ["code"] = code, ["message"] = text });

        private void Reply(string id, JsonObject message, string kind, JsonObject content)
        {
            if (!closed) send(Line(id, message, kind, content));
        }

        private static string Line(string id, JsonObject message, string kind, JsonObject content) =>
            ClaudeProtocol.McpReply(id, new JsonObject { ["jsonrpc"] = "2.0", ["id"] = message["id"]?.DeepClone() ?? 0, [kind] = content });

        private sealed class Call
        {
            public Call(string? inner) => Inner = inner;

            public string? Inner { get; }
            public CancellationTokenSource Source { get; } = new CancellationTokenSource();
        }
    }
}
