using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace Parley.Core
{
    public sealed class ChatController : IDisposable
    {
        private const int MaxHistory = 16 * 1024 * 1024;
        private const int MaxImages = 20;
        private static readonly HashSet<string> ImageTypes = new HashSet<string> { "image/png", "image/jpeg", "image/gif", "image/webp" };
        private readonly Action<string> post;
        private readonly Func<string?> locate;
        private readonly SessionStore store;
        private readonly ClaudeSettings settings;
        private readonly UpdateCheck updates;
        private readonly ProjectFiles files = new ProjectFiles();
        private readonly ConcurrentDictionary<string, JsonObject> pending = new ConcurrentDictionary<string, JsonObject>();
        private ClaudeProcess? process;
        private int run;
        private int request;
        private Task saves = Task.CompletedTask;

        public ChatController(Action<string> post, Func<string?> locate, SessionStore store, ClaudeSettings? settings = null, UpdateCheck? updates = null)
        {
            this.post = post;
            this.locate = locate;
            this.store = store;
            this.settings = settings ?? new ClaudeSettings();
            this.updates = updates ?? new UpdateCheck();
        }

        public string? Folder { get; set; }

        public bool Handle(JsonElement command)
        {
            try
            {
                return Run(command);
            }
            catch (ArgumentException error)
            {
                Fail(error.Message);
                return true;
            }
        }

        public void Stop()
        {
            Interlocked.Increment(ref run);
            process?.Dispose();
            process = null;
            pending.Clear();
        }

        public void Dispose() => Stop();

        private bool Run(JsonElement command)
        {
            switch (Text(command, "kind"))
            {
                case "start":
                    var resume = Text(command, "resume");
                    string? resumeAt = null;
                    if (resume != null && Folder != null && Text(command, "rewindTo") is { } rewindTo && (resumeAt = store.MessageBefore(Folder, resume, rewindTo)) == null)
                    {
                        Stop();
                        FailStart("That message was not found in the session, so the conversation was not rewound.");
                        return true;
                    }
                    Start(new StartOptions { ResumeAt = resumeAt, ResumeId = resume, Model = Text(command, "model"), Effort = Text(command, "effort"), Mode = Text(command, "mode"), Browser = Flag(command, "browser") == true }, Flag(command, "switchOnFlag"));
                    return true;
                case "send":
                    process?.Send(ClaudeProtocol.User(Text(command, "text") ?? "", Images(command), Text(command, "id")));
                    return true;
                case "answer":
                    Answer(command);
                    return true;
                case "rewindPreview":
                case "rewindFiles":
                    var kind = Text(command, "kind")!;
                    Ask(kind, id => ClaudeProtocol.RewindFiles(id, Text(command, "id") ?? "", kind == "rewindPreview"));
                    return true;
                case "interrupt":
                    Ask("interrupt", ClaudeProtocol.Interrupt);
                    return true;
                case "setModel":
                    var model = Text(command, "value");
                    Ask("setModel", id => ClaudeProtocol.SetModel(id, model == "default" ? null : model));
                    Ask("settings", ClaudeProtocol.Settings);
                    return true;
                case "setEffort":
                    Ask("setEffort", id => ClaudeProtocol.SetEffort(id, Text(command, "value") ?? ""));
                    Ask("settings", ClaudeProtocol.Settings);
                    return true;
                case "setMode":
                    Ask("setMode", id => ClaudeProtocol.SetMode(id, Text(command, "value") ?? ""));
                    return true;
                case "setFastMode":
                    Ask("setFastMode", id => ClaudeProtocol.SetFastMode(id, Flag(command, "on") == true));
                    return true;
                case "setSwitchOnFlag":
                    Ask("setSwitchOnFlag", id => ClaudeProtocol.SetSwitchOnFlag(id, Flag(command, "on") == true));
                    Ask("settings", ClaudeProtocol.Settings);
                    return true;
                case "settings":
                    Ask("settings", ClaudeProtocol.Settings);
                    return true;
                case "usage":
                    Ask("usage", ClaudeProtocol.Usage);
                    return true;
                case "context":
                    Ask("context", ClaudeProtocol.Context);
                    return true;
                case "panel":
                    var panel = Text(command, "name") ?? "";
                    Ask(panel, id => ClaudeProtocol.Panel(id, panel));
                    return true;
                case "mcpReconnect":
                    var reconnect = Text(command, "name") ?? "";
                    Ask("mcpReconnect", id => ClaudeProtocol.McpReconnect(id, reconnect));
                    return true;
                case "mcpToggle":
                    var toggle = Text(command, "name") ?? "";
                    Ask("mcpToggle", id => ClaudeProtocol.McpToggle(id, toggle, Flag(command, "on") == true));
                    return true;
                case "setOutputStyle":
                    var style = Text(command, "value") ?? "";
                    Ask("setOutputStyle", id => ClaudeProtocol.SetOutputStyle(id, style));
                    Ask("settings", ClaudeProtocol.Settings);
                    return true;
                case "plugins":
                    Plugins(null);
                    return true;
                case "setPlugin":
                    Plugins(ClaudeCommand.SetPlugin(Text(command, "id") ?? "", Text(command, "scope") ?? "", Flag(command, "on") == true));
                    return true;
                case "checkUpdate":
                    if (locate() is { } claude)
                        Background(_ => updates.Check(claude) is { } found ? new JsonObject { ["kind"] = "update", ["current"] = found.Current, ["newer"] = found.Newer }.ToJsonString() : null);
                    return true;
                case "addRule":
                case "removeRule":
                    var add = Text(command, "kind") == "addRule";
                    string source = Text(command, "source") ?? "", behavior = Text(command, "behavior") ?? "", rule = Text(command, "rule") ?? "";
                    Save(command, "list_permission_rules", folder =>
                    {
                        if (add) settings.AddRule(folder, source, behavior, rule.Trim());
                        else settings.RemoveRule(folder, source, behavior, rule);
                    });
                    return true;
                case "saveHook":
                case "removeHook":
                    var saveHook = Text(command, "kind") == "saveHook";
                    string place = Text(command, "source") ?? "", hookEvent = Text(command, "event") ?? "", matcher = Text(command, "matcher") ?? "";
                    var oldMatcher = Text(command, "oldMatcher");
                    JsonObject hook = Object(command, "hook") ?? new JsonObject(), oldHook = Object(command, "oldHook")!;
                    Save(command, "get_hooks_listing", folder =>
                    {
                        if (saveHook) settings.SaveHook(folder, place, hookEvent, matcher.Trim(), hook, oldMatcher, oldHook);
                        else settings.RemoveHook(folder, place, hookEvent, matcher, hook);
                    });
                    return true;
                case "addStyle":
                    string styleName = (Text(command, "name") ?? "").Trim(), about = (Text(command, "description") ?? "").Trim(), instructions = Text(command, "instructions") ?? "";
                    bool shared = Flag(command, "project") == true, keep = Flag(command, "keepCoding") == true;
                    Save(command, "output_style", folder =>
                    {
                        OutputStyles.Create(Path.Combine(shared ? Path.Combine(folder, ".claude") : SessionStore.DefaultConfigFolder(), "output-styles"), styleName, about, instructions, keep);
                        settings.SetOutputStyle(folder, styleName);
                    });
                    return true;
                case "setSkill":
                    string skill = Text(command, "name") ?? "", state = Text(command, "value") ?? "";
                    Save(command, "get_skills_dialog", folder => settings.SetSkill(folder, skill, state));
                    return true;
                case "setAutoMemory":
                    var memory = Flag(command, "on") == true;
                    Save(command, "get_memory_dialog", _ => settings.SetAutoMemory(memory));
                    return true;
                case "addMcp":
                    string added = Text(command, "name") ?? "", scope = Text(command, "scope") ?? "", transport = Text(command, "transport") ?? "", target = Text(command, "target") ?? "", extra = Text(command, "extra") ?? "";
                    var started = Volatile.Read(ref run);
                    Task.Run(Change(command, "mcp_status", folder =>
                    {
                        Mcp(folder, McpServers.AddArguments(added, scope), McpServers.Definition(transport, target, extra));
                        if (started == Volatile.Read(ref run)) Ask("mcpReconnect", id => ClaudeProtocol.McpReconnect(id, added));
                    }));
                    return true;
                case "removeMcp":
                    string removed = Text(command, "name") ?? "", from = Text(command, "scope") ?? "";
                    Task.Run(Change(command, "mcp_status", folder => Mcp(folder, McpServers.RemoveArguments(removed, from), null)));
                    return true;
                case "listSessions":
                    Background(folder => new JsonObject { ["kind"] = "sessions", ["items"] = new JsonArray(store.List(folder).Select(Item).ToArray<JsonNode?>()) }.ToJsonString());
                    return true;
                case "history":
                    var session = Text(command, "id") ?? "";
                    Background(folder => History(session, store.Transcript(folder, session)));
                    return true;
                case "files":
                    var query = Text(command, "query") ?? "";
                    Background(folder => new JsonObject { ["kind"] = "files", ["query"] = query, ["items"] = new JsonArray(files.Find(folder, query).Select(f => (JsonNode?)f).ToArray()) }.ToJsonString());
                    return true;
                default:
                    return false;
            }
        }

        private void Start(StartOptions options, bool? switchOnFlag)
        {
            Stop();
            var current = run;
            var executable = locate();
            if (executable == null || Folder == null || !Directory.Exists(Folder))
            {
                FailStart(executable == null ? "The claude command was not found." : "The folder for this chat no longer exists.");
                return;
            }
            var arguments = ClaudeProtocol.Arguments(options);
            post(new JsonObject { ["kind"] = "started", ["run"] = current }.ToJsonString());
            try
            {
                var started = new ClaudeProcess(executable, arguments, Folder, line => Received(current, line), (code, error) => Exited(current, code, error));
                process = started;
            }
            catch (Win32Exception error)
            {
                Exited(current, -1, $"The claude command could not start. {error.Message}");
                return;
            }
            Ask("initialize", ClaudeProtocol.Initialize);
            if (switchOnFlag is { } on) Ask("setSwitchOnFlag", id => ClaudeProtocol.SetSwitchOnFlag(id, on));
            Ask("settings", ClaudeProtocol.Settings);
        }

        private void Save(JsonElement command, string panel, Action<string> change)
        {
            var job = Change(command, panel, change);
            saves = saves.ContinueWith(_ => job(), TaskScheduler.Default);
        }

        private Action Change(JsonElement command, string panel, Action<string> change)
        {
            var folder = Folder;
            var saved = new JsonObject
            {
                ["kind"] = "saved",
                ["request"] = command.TryGetProperty("request", out var number) && number.TryGetInt32(out var value) ? value : 0,
                ["change"] = Text(command, "kind"),
                ["panel"] = panel,
                ["name"] = Text(command, "name"),
            };
            return () =>
            {
                try
                {
                    change(folder ?? throw new IOException("Open a folder first."));
                }
                catch (Exception error) when (IsExpected(error))
                {
                    saved["error"] = error.Message;
                }
                post(saved.ToJsonString());
            };
        }

        private void Mcp(string folder, string arguments, string? definition) =>
            ClaudeCommand.Run(locate() ?? throw new IOException("The claude command was not found."), arguments, folder, 30000, definition);

        private void Plugins(string? change)
        {
            var executable = locate();
            if (executable == null)
            {
                Fail("The claude command was not found.");
                return;
            }
            var current = Volatile.Read(ref run);
            Background(folder =>
            {
                if (change != null) ClaudeCommand.Run(executable, change, folder);
                var list = JsonNode.Parse(ClaudeCommand.Run(executable, ClaudeCommand.ListPlugins, folder)) as JsonArray ?? new JsonArray();
                if (current != Volatile.Read(ref run)) return null;
                if (change != null) Ask("reload_plugins", id => ClaudeProtocol.Panel(id, "reload_plugins"));
                var items = list.OfType<JsonObject>().Select(p => (JsonNode?)new JsonObject
                {
                    ["id"] = p["id"]?.DeepClone(),
                    ["version"] = p["version"]?.DeepClone(),
                    ["scope"] = p["scope"]?.DeepClone(),
                    ["enabled"] = p["enabled"]?.DeepClone(),
                    ["notes"] = p["notes"]?.DeepClone(),
                });
                return new JsonObject { ["kind"] = "plugins", ["items"] = new JsonArray(items.ToArray()) }.ToJsonString();
            });
        }

        private void FailStart(string error)
        {
            post(new JsonObject { ["kind"] = "started", ["run"] = run }.ToJsonString());
            Exited(run, -1, error);
        }

        private void Received(int from, string line)
        {
            if (from != Volatile.Read(ref run) || line[0] != '{') return;
            var shown = line.Contains("\"control_") ? Control(line) : line;
            if (shown != null) post($"{{\"kind\":\"cli\",\"run\":{from},\"event\":{shown}}}");
        }

        private string? Control(string line)
        {
            JsonObject? message;
            try
            {
                message = JsonNode.Parse(line) as JsonObject;
            }
            catch (JsonException)
            {
                return null;
            }
            var id = (message?["request_id"] as JsonValue)?.ToString() ?? "";
            switch (message?["type"]?.ToString())
            {
                case "control_request":
                    if (message["request"] is JsonObject body && (IsPermission(body) || IsFlagged(body)))
                    {
                        pending[id] = body;
                        return line;
                    }
                    process?.Send(ClaudeProtocol.Refuse(id, "Not supported by this client."));
                    return null;
                case "control_cancel_request":
                    pending.TryRemove(id, out _);
                    return line;
                case "control_response":
                    if (message["response"] is JsonObject servers && servers["request_id"]?.ToString().StartsWith("mcp_status-", StringComparison.Ordinal) == true && (servers["response"] as JsonObject)?["mcpServers"] is JsonArray list)
                        foreach (var server in list.OfType<JsonObject>()) server.Remove("config");
                    if (message["response"] is JsonObject response && response["request_id"]?.ToString().StartsWith("settings-", StringComparison.Ordinal) == true && response["response"] is JsonObject settings)
                        response["response"] = new JsonObject { ["applied"] = settings["applied"]?.DeepClone(), ["switchOnFlag"] = (settings["effective"] as JsonObject)?["switchModelsOnFlag"]?.DeepClone(), ["outputStyle"] = (settings["effective"] as JsonObject)?["outputStyle"]?.DeepClone() };
                    return message.ToJsonString();
                default:
                    return line;
            }
        }

        private void Exited(int from, int code, string error)
        {
            if (from != Volatile.Read(ref run)) return;
            pending.Clear();
            post(new JsonObject { ["kind"] = "exit", ["run"] = from, ["code"] = code, ["error"] = error }.ToJsonString());
        }

        private void Answer(JsonElement command)
        {
            var id = Text(command, "id") ?? "";
            if (process == null || !pending.TryRemove(id, out var asked)) return;
            if (IsFlagged(asked))
            {
                var choice = Text(command, "choice");
                process.Send(ClaudeProtocol.DialogChoice(id, ClaudeProtocol.FlaggedChoices.Contains(choice) ? choice : null));
                return;
            }
            var message = Text(command, "message");
            if (Flag(command, "allow") != true)
            {
                process.Send(ClaudeProtocol.Deny(id, message ?? "The user said no. Stop and wait for their next message.", message == null));
                return;
            }
            var tool = asked["tool_name"]?.ToString();
            var input = (JsonObject)asked["input"]!.DeepClone();
            if (tool == "AskUserQuestion" && command.TryGetProperty("answers", out var answers) && answers.ValueKind == JsonValueKind.Object)
                input["answers"] = JsonNode.Parse(answers.GetRawText());
            JsonNode? permissions = null;
            if (Flag(command, "always") == true) permissions = asked["permission_suggestions"];
            if (tool == "ExitPlanMode" && Text(command, "mode") is { } mode && ClaudeProtocol.Modes.Contains(mode))
                permissions = new JsonArray(new JsonObject { ["type"] = "setMode", ["mode"] = mode, ["destination"] = "session" });
            process.Send(ClaudeProtocol.Allow(id, input, permissions));
        }

        private static IReadOnlyCollection<ImageAttachment> Images(JsonElement command)
        {
            if (!command.TryGetProperty("images", out var images) || images.ValueKind != JsonValueKind.Array) return Array.Empty<ImageAttachment>();
            return images.EnumerateArray()
                .Where(i => i.ValueKind == JsonValueKind.Object && ImageTypes.Contains(Text(i, "mediaType") ?? "") && Text(i, "data") != null)
                .Take(MaxImages)
                .Select(i => new ImageAttachment(Text(i, "mediaType")!, Text(i, "data")!))
                .ToList();
        }

        private static string History(string session, IReadOnlyList<string> records)
        {
            var first = records.Count;
            var size = 0;
            while (first > 0 && size + records[first - 1].Length <= MaxHistory) size += records[--first].Length;
            return $"{{\"kind\":\"history\",\"id\":{JsonSerializer.Serialize(session)},\"partial\":{(first > 0 ? "true" : "false")},\"records\":[{string.Join(",", records.Skip(first))}]}}";
        }

        private static JsonNode Item(SessionInfo session) =>
            new JsonObject { ["id"] = session.Id, ["title"] = session.Title, ["modified"] = new DateTimeOffset(session.Modified).ToUnixTimeMilliseconds() };

        private void Ask(string name, Func<string, string> build) =>
            process?.Send(build($"{name}-{Interlocked.Increment(ref request)}"));

        private void Background(Func<string, string?> work)
        {
            var folder = Folder;
            if (folder == null) return;
            Task.Run(() =>
            {
                try
                {
                    if (work(folder) is { } message) post(message);
                }
                catch (Exception error) when (IsExpected(error))
                {
                    Fail(error.Message);
                }
            });
        }

        private static bool IsExpected(Exception error) =>
            error is IOException || error is UnauthorizedAccessException || error is JsonException || error is InvalidOperationException || error is Win32Exception || error is ArgumentException;

        private void Fail(string text) => post(new JsonObject { ["kind"] = "error", ["text"] = text }.ToJsonString());

        private static bool IsPermission(JsonObject request) =>
            request["subtype"]?.ToString() == "can_use_tool" && request["input"] is JsonObject;

        private static bool IsFlagged(JsonObject request) =>
            request["subtype"]?.ToString() == "request_user_dialog" && request["dialog_kind"]?.ToString() == ClaudeProtocol.FlaggedDialog;

        private static JsonObject? Object(JsonElement element, string name) =>
            element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Object ? JsonNode.Parse(value.GetRawText()) as JsonObject : null;

        private static bool? Flag(JsonElement element, string name) =>
            element.TryGetProperty(name, out var value) && (value.ValueKind == JsonValueKind.True || value.ValueKind == JsonValueKind.False) ? value.GetBoolean() : (bool?)null;

        private static string? Text(JsonElement element, string name) =>
            element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }
}
