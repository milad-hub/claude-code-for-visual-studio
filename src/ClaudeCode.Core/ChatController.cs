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

namespace ClaudeCode.Core
{
    public sealed class ChatController : IDisposable
    {
        private const int MaxHistory = 16 * 1024 * 1024;
        private const int MaxImages = 20;
        private const string Chosen = "chosen_input";
        private static readonly HashSet<string> ImageTypes = new HashSet<string> { "image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf" };
        private readonly Action<string> post;
        private readonly Func<string?> locate;
        private static readonly ConcurrentDictionary<ChatController, string> Running = new ConcurrentDictionary<ChatController, string>();
        private static readonly object SessionGate = new object();
        private readonly SessionStore store;
        private readonly SessionFiles sessions;
        private readonly ClaudeSettings settings;
        private readonly UpdateCheck updates;
        private readonly ProjectFiles files = new ProjectFiles();
        private readonly ConcurrentDictionary<string, JsonObject> pending = new ConcurrentDictionary<string, JsonObject>();
        private ClaudeProcess? process;
        private ToolServer? server;
        private int run;
        private int request;
        private Task saves = Task.CompletedTask;
        private volatile JsonObject[]? catalog;
        private volatile bool saveAll;
        private volatile bool readsDebugger;
        private readonly ConcurrentDictionary<string, TaskCompletionSource<string?>> questions = new ConcurrentDictionary<string, TaskCompletionSource<string?>>();

        public ChatController(Action<string> post, Func<string?> locate, SessionStore store, ClaudeSettings? settings = null, UpdateCheck? updates = null)
        {
            this.post = post;
            this.locate = locate;
            this.store = store;
            sessions = new SessionFiles(store);
            this.settings = settings ?? new ClaudeSettings();
            this.updates = updates ?? new UpdateCheck();
        }

        public string? Folder { get; set; }

        public bool ReadsDebugger => readsDebugger;
        public IReadOnlyList<Tool> Tools { get; set; } = Array.Empty<Tool>();

        public Func<Func<string, bool>, CancellationToken, Task<string?>>? SaveFiles { get; set; }

        public Func<string?>? Context { get; set; }

        public string? Session => Running.TryGetValue(this, out var session) ? session : null;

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
            server?.Dispose();
            server = null;
            process?.Dispose();
            process = null;
            lock (SessionGate) Running.TryRemove(this, out _);
            pending.Clear();
        }

        private void Claim(int current, string session)
        {
            lock (SessionGate)
                if (current == Volatile.Read(ref run)) Running[this] = session;
        }

        public Task<bool> Release(TimeSpan limit)
        {
            var ending = process?.Ended ?? Task.CompletedTask;
            Stop();
            return Finished(ending, limit);
        }

        private static async Task<bool> Finished(Task ending, TimeSpan limit) =>
            await Task.WhenAny(ending, Task.Delay(limit)).ConfigureAwait(false) == ending;

        public void Dispose() => Stop();

        public FileChange? Proposed(string id) =>
            pending.TryGetValue(id, out var asked) && Input(asked) is { } input ? FileChanges.Proposed(asked["tool_name"]?.ToString() ?? "", input) : null;

        public void Change(string id, FileChange shown, string text)
        {
            if (FileChanges.Same(text, shown.After ?? "") || !pending.TryGetValue(id, out var asked) || !(Input(asked) is { } input)) return;
            Take(id, asked, FileChanges.Changed(asked["tool_name"]?.ToString() ?? "", input, shown, text));
        }

        private void Pick(string id, string text)
        {
            if (pending.TryGetValue(id, out var asked) && asked["input"] is JsonObject input && FileChanges.Picked(asked["tool_name"]?.ToString() ?? "", input, text) is { } picked) Take(id, asked, picked);
        }

        private void Take(string id, JsonObject asked, JsonObject input)
        {
            var changed = (JsonObject)asked.DeepClone();
            changed[Chosen] = input;
            pending.TryUpdate(id, changed, asked);
        }

        private static JsonObject? Input(JsonObject asked) => (asked[Chosen] ?? asked["input"]) as JsonObject;

        public IReadOnlyList<TurnChange> TurnChanges(string session, string prompt, string? next) =>
            Folder is { } folder ? FileChanges.InTurn(folder, store.Turn(folder, session, prompt, next), store.Backups(folder, session)) : Array.Empty<TurnChange>();

        public IReadOnlyList<FileChange> Changes(string session) =>
            Folder is { } folder ? FileChanges.InSession(store.Transcript(folder, session)) : Array.Empty<FileChange>();

        private bool Run(JsonElement command)
        {
            switch (Text(command, "kind"))
            {
                case "start":
                    saveAll = Flag(command, "saveAll") == true;
                    readsDebugger = Flag(command, "readDebugger") == true;
                    var resume = Text(command, "resume");
                    string? resumeAt = null;
                    if (resume != null && Folder != null && Text(command, "rewindTo") is { } rewindTo && (resumeAt = store.MessageBefore(Folder, resume, rewindTo)) == null)
                    {
                        Stop();
                        FailStart("That message was not found in the session, so the conversation was not rewound.");
                        return true;
                    }
                    Start(new StartOptions { Suggestions = Flag(command, "suggestions") != false, ResumeAt = resumeAt, ResumeId = resume, Fork = Flag(command, "fork") == true, Model = Text(command, "model"), Effort = Text(command, "effort"), Mode = Flag(command, "reopened") == true && resume != null && Folder != null ? Reopened(store.LastMode(Folder, resume), Text(command, "mode")) : Text(command, "mode"), Browser = Flag(command, "browser") == true }, Flag(command, "switchOnFlag"));
                    return true;
                case "send":
                    var now = Flag(command, "now") == true;
                    process?.Send(ClaudeProtocol.User(Text(command, "text") ?? "", Images(command), Text(command, "id"), now, Flag(command, "share") == true ? Context?.Invoke() : null));
                    if (now) Ask("sendNow", id => ClaudeProtocol.Interrupt(id, false));
                    return true;
                case "taskOutput":
                case "liveOutput":
                    Ask(Text(command, "kind")!, id => ClaudeProtocol.TaskOutput(id, Text(command, "id") ?? ""));
                    return true;
                case "stopTask":
                    Ask("stopTask", id => ClaudeProtocol.StopTask(id, Text(command, "id") ?? ""));
                    return true;
                case "moveToBackground":
                    Ask("moveToBackground", id => ClaudeProtocol.MoveToBackground(id, Text(command, "id") ?? ""));
                    return true;
                case "cancelQueued":
                    Ask("cancelQueued", id => ClaudeProtocol.CancelQueued(id, Text(command, "id") ?? ""));
                    return true;
                case "pick":
                    if (Text(command, "text") is { } picked) Pick(Text(command, "id") ?? "", picked);
                    return true;
                case "sideQuestion":
                    if (Text(command, "question")?.Trim() is { Length: > 0 } question && command.TryGetProperty("number", out var number) && number.TryGetInt32(out var turn)) Ask($"sideQuestion-{turn}", id => ClaudeProtocol.SideQuestion(id, question));
                    return true;
                case "answer":
                    Answer(command);
                    return true;
                case "answerForm":
                    AnswerForm(command);
                    return true;
                case "rewindPreview":
                case "rewindFiles":
                    var kind = Text(command, "kind")!;
                    Ask(kind, id => ClaudeProtocol.RewindFiles(id, Text(command, "id") ?? "", kind == "rewindPreview"));
                    return true;
                case "interrupt":
                    Ask("interrupt", id => ClaudeProtocol.Interrupt(id, true));
                    return true;
                case "setModel":
                    var model = Text(command, "value");
                    Ask("setModel", id => ClaudeProtocol.SetModel(id, model == "default" ? null : model));
                    return true;
                case "setEffort":
                    Ask("setEffort", id => ClaudeProtocol.SetEffort(id, Text(command, "value") ?? ""));
                    return true;
                case "setMode":
                    Ask("setMode", id => ClaudeProtocol.SetMode(id, Text(command, "value") ?? ""));
                    return true;
                case "setFastMode":
                    Ask("setFastMode", id => ClaudeProtocol.SetFastMode(id, Flag(command, "on") == true));
                    return true;
                case "setSwitchOnFlag":
                    Ask("setSwitchOnFlag", id => ClaudeProtocol.SetSwitchOnFlag(id, Flag(command, "on") == true));
                    return true;
                case "setSaveAll":
                    saveAll = Flag(command, "on") == true;
                    return true;
                case "setReadDebugger":
                    readsDebugger = Flag(command, "on") == true;
                    if (Tools.Count > 0) Ask("tools", ClaudeProtocol.ToolsChanged);
                    return true;
                case "settings":
                    Ask("settings", ClaudeProtocol.Settings);
                    return true;
                case "setUltracode":
                    Ask("setUltracode", id => ClaudeProtocol.SetUltracode(id, Flag(command, "on") == true));
                    return true;
                case "usage":
                    Ask("usage", id => ClaudeProtocol.Usage(id, Flag(command, "full") == true));
                    return true;
                case "context":
                    Ask("context", ClaudeProtocol.Context);
                    return true;
                case "panel":
                    var panel = Text(command, "name") ?? "";
                    Ask(panel, id => ClaudeProtocol.Panel(id, panel));
                    if (panel == "mcp_status") Background(folder => new JsonObject { ["kind"] = "mcpProblems", ["items"] = McpServers.Problems(folder, store.AccountFile) }.ToJsonString());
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
                    return true;
                case "plugins":
                    Plugins();
                    return true;
                case "pluginChange":
                    string action = Text(command, "action") ?? "", plugin = Text(command, "name") ?? "", at = Text(command, "scope") ?? "";
                    PluginJob(command, folder =>
                    {
                        ClaudeCommand.Run(Executable(), ClaudeCommand.PluginChange(action, plugin.Trim(), at), folder, 180000);
                        if (action.EndsWith("Market", StringComparison.Ordinal)) catalog = null;
                    });
                    return true;
                case "setPluginOptions":
                    var configured = Text(command, "name") ?? "";
                    var values = (Object(command, "values") ?? new JsonObject()).ToJsonString();
                    PluginJob(command, folder => ClaudeCommand.Run(Executable(), ClaudeCommand.PluginOptions(configured, true), folder, 60000, values));
                    return true;
                case "pluginOptions":
                    var asked = Text(command, "name") ?? "";
                    Background(folder => Options(asked, JsonNode.Parse(ClaudeCommand.Run(Executable(), ClaudeCommand.PluginOptions(asked, false), folder)) as JsonObject ?? throw new JsonException()));
                    return true;
                case "pluginSearch":
                    var wanted = Text(command, "query") ?? "";
                    Background(folder => Search(folder, wanted));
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
                    var archived = Flag(command, "archived") == true;
                    Background(folder => Listed(folder, archived));
                    return true;
                case "sessionAction":
                    var sessionAction = SessionAction.From(command);
                    Background(folder => Act(folder, sessionAction));
                    return true;
                case "title":
                    var titled = Text(command, "id") ?? "";
                    Background(folder => store.Title(folder, titled) is { } name ? new JsonObject { ["kind"] = "title", ["id"] = titled, ["title"] = name }.ToJsonString() : null);
                    return true;
                case "changes":
                    var reviewed = Text(command, "id") ?? "";
                    Background(folder => new JsonObject { ["kind"] = "changes", ["id"] = reviewed, ["items"] = new JsonArray(Changes(reviewed).Select(c => (JsonNode?)new JsonObject { ["path"] = c.Path, ["added"] = c.Added, ["removed"] = c.Removed }).ToArray()) }.ToJsonString());
                    return true;
                case "turnChanges":
                    string of = Text(command, "id") ?? "", prompt = Text(command, "prompt") ?? "";
                    var next = Text(command, "next");
                    Background(folder => new JsonObject { ["kind"] = "turnChanges", ["id"] = of, ["prompt"] = prompt, ["items"] = new JsonArray(TurnChanges(of, prompt, next).Select(c => (JsonNode?)new JsonObject { ["path"] = c.Change.Path, ["added"] = c.Change.Added, ["removed"] = c.Change.Removed, ["created"] = c.Created, ["note"] = c.Note }).ToArray()) }.ToJsonString());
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

        private static string? Reopened(string? used, string? preferred) =>
            used == null || used == preferred && ClaudeProtocol.Modes.Contains(used) ? preferred
            : used == "plan" || used == "default" ? used
            : preferred == null ? null : "default";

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
            if (options.ResumeId is { } resumed && !options.Fork) Claim(current, resumed);
            var tools = Tools;
            ClaudeProcess? started = null;
            var saver = SaveFiles;
            var serving = server = new ToolServer(tools, line => started?.Send(line), saver == null ? null : (about, cancel) =>
                SaveHook.Wanted(about, saveAll) is { } wanted ? saver(wanted, cancel) : Task.FromResult<string?>(null));
            try
            {
                process = started = new ClaudeProcess(executable, arguments, Folder, line => Received(current, serving, line), (code, error) =>
                {
                    serving.Dispose();
                    Exited(current, code, error);
                });
            }
            catch (Win32Exception error)
            {
                Exited(current, -1, $"The claude command could not start. {error.Message}");
                return;
            }
            Ask("initialize", id => ClaudeProtocol.Initialize(id, tools.Count > 0, saver != null));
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
            ClaudeCommand.Run(Executable(), arguments, folder, 30000, definition);

        private string Executable() => locate() ?? throw new IOException("The claude command was not found.");

        private void PluginJob(JsonElement command, Action<string> change)
        {
            var started = Volatile.Read(ref run);
            Task.Run(Change(command, "plugins", folder =>
            {
                change(folder);
                if (started == Volatile.Read(ref run)) Ask("reload_plugins", id => ClaudeProtocol.Panel(id, "reload_plugins"));
            }));
        }

        private void Plugins() =>
            Background(folder =>
            {
                var executable = Executable();
                var markets = Task.Run(() => JsonNode.Parse(ClaudeCommand.Run(executable, ClaudeCommand.ListMarketplaces, folder)) as JsonArray);
                var list = JsonNode.Parse(ClaudeCommand.Run(executable, ClaudeCommand.ListPlugins, folder)) as JsonArray;
                return new JsonObject
                {
                    ["kind"] = "plugins",
                    ["items"] = Pick(list, "id", "version", "scope", "enabled", "notes", "displayName", "summary", "hasUserConfig", "projectEnabled"),
                    ["markets"] = Pick(markets.GetAwaiter().GetResult(), "name", "source", "repo", "url", "path"),
                }.ToJsonString();
            });

        private static JsonArray Pick(JsonArray? list, params string[] names) =>
            new JsonArray((list ?? new JsonArray()).OfType<JsonObject>().Select(item => (JsonNode?)Pick(item, names)).ToArray());

        private static JsonObject Pick(JsonObject item, string[] names)
        {
            var picked = new JsonObject();
            foreach (var name in names)
                if (item[name] is { } value) picked[name] = value.DeepClone();
            return picked;
        }

        private static string Options(string name, JsonObject found)
        {
            if (found["schema"] is JsonObject schema && found["inputs"] is JsonObject inputs)
                foreach (var secret in schema.Where(o => (o.Value as JsonObject)?["sensitive"] is JsonValue flag && flag.TryGetValue<bool>(out var on) && on).Select(o => o.Key).ToList())
                    inputs[secret] = "";
            return new JsonObject { ["kind"] = "pluginOptions", ["name"] = name, ["options"] = Pick(found, new[] { "displayName", "schema", "inputs", "choices", "configured" }) }.ToJsonString();
        }

        private string Search(string folder, string query)
        {
            var known = catalog ??= ((JsonNode.Parse(ClaudeCommand.Run(Executable(), ClaudeCommand.ListAvailable, folder, 60000)) as JsonObject)?["available"] as JsonArray ?? new JsonArray())
                .OfType<JsonObject>().Select(p => Pick(p, new[] { "pluginId", "name", "description", "marketplaceName", "installCount" })).ToArray();
            var words = query.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            bool Has(JsonObject item, string field, string word) => item[field]?.ToString().IndexOf(word, StringComparison.OrdinalIgnoreCase) >= 0;
            var found = known.Where(p => words.All(w => Has(p, "name", w) || Has(p, "description", w) || Has(p, "marketplaceName", w)))
                .OrderByDescending(p => words.Length > 0 && words.All(w => Has(p, "name", w)))
                .ThenByDescending(p => p["installCount"] is JsonValue count && count.TryGetValue<double>(out var installs) ? installs : 0)
                .ToList();
            return new JsonObject { ["kind"] = "pluginResults", ["query"] = query, ["total"] = found.Count, ["items"] = new JsonArray(found.Take(40).Select(p => p.DeepClone()).ToArray()) }.ToJsonString();
        }

        private void FailStart(string error)
        {
            post(new JsonObject { ["kind"] = "started", ["run"] = run }.ToJsonString());
            Exited(run, -1, error);
        }

        private void Received(int from, ToolServer tools, string line)
        {
            if (from != Volatile.Read(ref run) || line[0] != '{') return;
            if (line.Contains("\"subtype\":\"init\"") && SessionStore.TryParse(line, out var init) && Text(init, "type") == "system" && Text(init, "session_id") is { } session) Claim(from, session);
            var shown = line.Contains("\"control_") ? Control(tools, line) : line;
            if (shown != null) post($"{{\"kind\":\"cli\",\"run\":{from},\"event\":{shown}}}");
        }

        private string? Control(ToolServer tools, string line)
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
                    if (message["request"] is JsonObject asked && tools.Handle(id, asked)) return null;
                    if (message["request"] is JsonObject body && (IsPermission(body) || IsFlagged(body) || IsForm(body)))
                    {
                        pending[id] = body;
                        return line;
                    }
                    process?.Send(ClaudeProtocol.Refuse(id, "Not supported by this client."));
                    return null;
                case "control_cancel_request":
                    pending.TryRemove(id, out _);
                    tools.Cancel(id);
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
            Running.TryRemove(this, out _);
            pending.Clear();
            post(new JsonObject { ["kind"] = "exit", ["run"] = from, ["code"] = code, ["error"] = error }.ToJsonString());
        }

        private void AnswerForm(JsonElement command)
        {
            var id = Text(command, "id") ?? "";
            if (process == null || !pending.TryGetValue(id, out var asked) || !IsForm(asked) || !pending.TryRemove(id, out _)) return;
            var fields = (asked["requested_schema"] as JsonObject)?["properties"] as JsonObject;
            var content = fields == null ? null : Object(command, "content") ?? new JsonObject();
            foreach (var unknown in content?.Select(f => f.Key).Where(name => !fields!.ContainsKey(name)).ToList() ?? new List<string>()) content!.Remove(unknown);
            process.Send(ClaudeProtocol.FormAnswer(id, Text(command, "action"), content));
        }

        public async Task<string?> ConfirmAsync(string tool, JsonObject about, CancellationToken cancel)
        {
            var id = $"own-{Interlocked.Increment(ref request)}";
            var from = Volatile.Read(ref run);
            var body = new JsonObject { ["subtype"] = "can_use_tool", ["tool_name"] = ToolServer.Prefix + tool, ["input"] = about, ["mcp_server"] = new JsonObject { ["name"] = ToolServer.Name, ["source"] = "sdk" } };
            var question = questions[id] = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
            pending[id] = body;
            void Show(JsonObject shown) => post(new JsonObject { ["kind"] = "cli", ["run"] = from, ["event"] = shown }.ToJsonString());
            Show(new JsonObject { ["type"] = "control_request", ["request_id"] = id, ["request"] = body.DeepClone() });
            using (cancel.Register(() => question.TrySetCanceled()))
            {
                try
                {
                    return await question.Task.ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    Show(new JsonObject { ["type"] = "control_cancel_request", ["request_id"] = id });
                    throw;
                }
                finally
                {
                    questions.TryRemove(id, out _);
                    pending.TryRemove(id, out _);
                }
            }
        }

        private void Answer(JsonElement command)
        {
            var id = Text(command, "id") ?? "";
            if (process == null || !pending.TryGetValue(id, out var asked) || IsForm(asked) || !pending.TryRemove(id, out _)) return;
            if (questions.TryRemove(id, out var question))
            {
                question.TrySetResult(Flag(command, "allow") == true ? null : Text(command, "message") ?? "The user said no. Stop and wait for their next message.");
                return;
            }
            if (IsFlagged(asked))
            {
                var choice = Text(command, "choice");
                process.Send(ClaudeProtocol.DialogChoice(id, ClaudeProtocol.FlaggedChoices.Contains(choice) ? choice : null));
                return;
            }
            var message = Text(command, "message");
            if (Flag(command, "allow") != true)
            {
                process.Send(ClaudeProtocol.Deny(id, message ?? "The user said no. Stop and wait for their next message.", message == null && asked["agent_id"] == null));
                return;
            }
            var tool = asked["tool_name"]?.ToString();
            var input = (JsonObject)Input(asked)!.DeepClone();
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
            new JsonObject { ["id"] = session.Id, ["title"] = session.Title, ["modified"] = new DateTimeOffset(session.Modified).ToUnixTimeMilliseconds(), ["version"] = session.Version };

        private string Listed(string folder, bool archived) =>
            new JsonObject { ["kind"] = "sessions", ["archived"] = archived, ["items"] = new JsonArray(store.List(folder, archived).Select(Item).ToArray<JsonNode?>()) }.ToJsonString();

        private string Act(string folder, SessionAction action)
        {
            var done = new JsonArray();
            var failed = new JsonArray();
            foreach (var (id, version) in action.Items)
                try
                {
                    Act(folder, action, id, version);
                    done.Add(id);
                }
                catch (Exception error) when (IsExpected(error))
                {
                    failed.Add(new JsonObject { ["id"] = id, ["text"] = error.Message });
                }
            post(Listed(folder, action.Archived));
            return new JsonObject { ["kind"] = "sessionDone", ["action"] = action.Name, ["done"] = done, ["failed"] = failed }.ToJsonString();
        }

        private void Act(string folder, SessionAction action, string id, string version)
        {
            if (action.Name == "rename" && Running.TryGetValue(this, out var own) && own == id)
            {
                Ask("renameSession", request => ClaudeProtocol.RenameSession(request, action.Title));
                return;
            }
            lock (SessionGate)
            {
                if (Running.Values.Contains(id)) throw new InvalidOperationException("This session is open in a chat. Close it there first.");
                if (action.Name == "rename") sessions.Rename(folder, id, action.Title, action.Archived);
                else if (action.Name == "delete") sessions.Delete(folder, id, version, action.Archived);
                else if (action.Name == "archive" || action.Name == "unarchive") sessions.Move(folder, id, action.Name == "archive");
                else throw new ArgumentException("Unknown action.");
            }
        }

        public string? SessionFile(string id, bool archived)
        {
            try
            {
                return Folder is { } folder ? sessions.PathOf(folder, id, archived) : null;
            }
            catch (InvalidOperationException error)
            {
                Fail(error.Message);
                return null;
            }
        }

        public void Export(string id, bool archived, string target) =>
            Background(folder =>
            {
                sessions.Export(folder, id, archived, target);
                return new JsonObject { ["kind"] = "sessionDone", ["action"] = "export", ["done"] = new JsonArray(id), ["failed"] = new JsonArray() }.ToJsonString();
            });

        public void Import(IReadOnlyList<string> files) =>
            Background(folder =>
            {
                var done = new JsonArray();
                var failed = new JsonArray();
                foreach (var file in files)
                {
                    string? problem;
                    try
                    {
                        problem = sessions.Import(folder, file);
                    }
                    catch (Exception error) when (IsExpected(error))
                    {
                        problem = error.Message;
                    }
                    if (problem == null) done.Add(Path.GetFileNameWithoutExtension(file));
                    else failed.Add(new JsonObject { ["id"] = Path.GetFileName(file), ["text"] = problem });
                }
                post(Listed(folder, false));
                return new JsonObject { ["kind"] = "sessionDone", ["action"] = "import", ["done"] = done, ["failed"] = failed }.ToJsonString();
            });

        private sealed class SessionAction
        {
            public string Name { get; private set; } = "";
            public string Title { get; private set; } = "";
            public bool Archived { get; private set; }
            public IReadOnlyList<(string Id, string Version)> Items { get; private set; } = Array.Empty<(string, string)>();

            public static SessionAction From(JsonElement command) => new SessionAction
            {
                Name = Text(command, "action") ?? "",
                Title = Text(command, "title") ?? "",
                Archived = Flag(command, "archived") == true,
                Items = command.TryGetProperty("items", out var items) && items.ValueKind == JsonValueKind.Array
                    ? items.EnumerateArray().Select(i => (Text(i, "id") ?? "", Text(i, "version") ?? "")).ToList()
                    : new List<(string, string)>(),
            };
        }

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

        private static bool IsForm(JsonObject request) => request["subtype"]?.ToString() == "elicitation";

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
