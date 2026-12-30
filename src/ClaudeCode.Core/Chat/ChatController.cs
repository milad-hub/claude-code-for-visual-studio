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
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

public sealed class ChatController : IDisposable
{
    private const int MaxHistory = 16 * 1024 * 1024;
    private const int MaxImages = 20;
    private static readonly HashSet<string> ImageTypes = new HashSet<string> { "image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf" };
    private readonly Action<string> post;
    private readonly Func<string?> locate;
    private readonly SessionStore store;
    private readonly SessionActions sessions;
    private readonly SettingsCommands settings;
    private readonly BackgroundWork background;
    private readonly PermissionRequests requests = new PermissionRequests();
    private readonly EditedFiles edited = new EditedFiles();
    private readonly UpdateCheck updates;
    private readonly Consultations consult;
    private readonly AdviserCommands advisers;
    private readonly ProjectFiles files = new ProjectFiles();
    private readonly object gate = new object();
    private ClaudeProcess? process;
    private volatile ConcurrentQueue<string>? early;
    private ToolServer? server;
    private int run;
    private int request;
    private volatile bool saveAll;
    private volatile bool readsDebugger;

    public ChatController(
        Action<string> post,
        Func<string?> locate,
        SessionStore store,
        ClaudeSettings? settings = null,
        UpdateCheck? updates = null,
        OwnActions? actions = null
    )
    {
        this.post = post;
        this.locate = locate;
        this.store = store;
        background = new BackgroundWork(() => Folder, post);
        var family = new BackgroundWork(() => Home ?? Folder, post);
        sessions = new SessionActions(store, family, title => Ask("renameSession", id => ClaudeProtocol.RenameSession(id, title)));
        settings ??= new ClaudeSettings();
        this.settings = new SettingsCommands(() => Folder, post, settings, background, Executable, AskLater, actions ?? new OwnActions());
        this.updates = updates ?? new UpdateCheck();
        advisers = new AdviserCommands(locate);
        consult = new Consultations(
            () => KnownAdvisers.With(locate, OwnAdvisers),
            message => post(message.ToJsonString()),
            () => Folder,
            ConfirmAsync
        );
    }

    public string? Folder { get; set; }
    internal Consultations Consult => consult;

    public OwnAdvisers OwnAdvisers
    {
        get => advisers.Own;
        set => advisers.Own = value;
    }

    public string? Home { get; set; }

    public string Name
    {
        get => edited.Chat;
        set => edited.Chat = value;
    }

    public bool ReadsDebugger => readsDebugger;

    public IReadOnlyList<Tool> Tools { get; set; } = Array.Empty<Tool>();

    public Func<Func<string, bool>, CancellationToken, Task<string?>>? SaveFiles { get; set; }

    public Func<string?>? Context { get; set; }

    public string? Session => sessions.Current;

    public bool Handle(JsonElement command)
    {
        try
        {
            return Talk(command) || Configure(command) || settings.Handle(command) || Look(command);
        }
        catch (ArgumentException error)
        {
            background.Fail(error.Message);
            return true;
        }
    }

    public void Stop()
    {
        lock (gate)
        {
            Interlocked.Increment(ref run);
            early = null;
            sessions.Free();
            requests.Clear();
            edited.Clear();
        }
        consult.End();
        server?.Dispose();
        server = null;
        process?.Dispose();
        process = null;
    }

    public Task<bool> Release(TimeSpan limit)
    {
        var ending = process?.Ended ?? Task.CompletedTask;
        Stop();
        return Finished(ending, limit);
    }

    public void Dispose() => Stop();

    public FileChange? Proposed(string id) => requests.Proposed(id);

    public void Change(string id, FileChange shown, string text) => requests.Change(id, shown, text);

    public IReadOnlyList<TurnChange> TurnChanges(string session, string prompt, string? next) =>
        Folder is { } folder
            ? FileChanges.InTurn(folder, store.Turn(folder, session, prompt, next), store.Backups(folder, session))
            : Array.Empty<TurnChange>();

    public IReadOnlyList<FileChange> Changes(string session) =>
        Folder is { } folder ? FileChanges.InSession(store.Transcript(folder, session)) : Array.Empty<FileChange>();

    public string? SessionFile(string id, bool archived) => sessions.PathOf(Home ?? Folder, id, archived);

    public string? PlaceOf(string id) =>
        (Home ?? Folder) is { } home && store.Place(home, id) is { } place && (place == home || Directory.Exists(place)) ? place : null;

    public void Export(string id, bool archived, string target) => sessions.Export(id, archived, target);

    public void Import(IReadOnlyList<string> files) => sessions.Import(files);

    public Task<string?> ConfirmAsync(string tool, JsonObject about, CancellationToken cancel)
    {
        var from = Volatile.Read(ref run);
        void Show(JsonNode shown) => post(new JsonObject { ["kind"] = "cli", ["run"] = from, ["event"] = shown }.ToJsonString());
        return requests.ConfirmAsync($"own-{Interlocked.Increment(ref request)}", tool, about, Show, cancel);
    }

    private bool Talk(JsonElement command)
    {
        switch (Text(command, "kind"))
        {
            case "start":
                Start(command);
                return true;
            case "send":
                var now = Flag(command, "now") == true;
                var context = Flag(command, "share") == true ? Context?.Invoke() : null;
                var images = Images(command);
                var wish = consult.Ask(ConsultOf(command), Text(command, "id"), images);
                Say(ClaudeProtocol.User((Text(command, "text") ?? "") + wish, images, Text(command, "id"), now, Pasted(command).Append(context)));
                if (now)
                    Ask("sendNow", id => ClaudeProtocol.Interrupt(id, false));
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
                if (Text(command, "text") is { } picked) requests.Pick(Text(command, "id") ?? "", picked);
                return true;
            case "sideQuestion":
                if (
                    Text(command, "question")?.Trim() is { Length: > 0 } question
                    && command.TryGetProperty("number", out var number)
                    && number.TryGetInt32(out var turn)
                )
                    Ask($"sideQuestion-{turn}", id => ClaudeProtocol.SideQuestion(id, question));
                return true;
            case "answer":
                if (process is { } asking && requests.Answer(command, consult.AskNow(ConsultOf(command))) is { } answer) asking.Send(answer);
                return true;
            case "answerForm":
                if (process is { } waiting && requests.AnswerForm(command) is { } form) waiting.Send(form);
                return true;
            case "rewindPreview":
            case "rewindFiles":
                var kind = Text(command, "kind")!;
                Ask(kind, id => ClaudeProtocol.RewindFiles(id, Text(command, "id") ?? "", kind == "rewindPreview"));
                return true;
            case "interrupt":
                Ask("interrupt", id => ClaudeProtocol.Interrupt(id, true));
                return true;
            default:
                return false;
        }
    }

    private bool Configure(JsonElement command)
    {
        switch (Text(command, "kind"))
        {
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
            case "remoteOn":
                Ask("remoteOn", id => ClaudeProtocol.RemoteControl(id, true));
                return true;
            case "remoteOff":
                Ask("remoteOff", id => ClaudeProtocol.RemoteControl(id, false));
                return true;
            case "setSaveAll":
                saveAll = Flag(command, "on") == true;
                return true;
            case "setReadDebugger":
                readsDebugger = Flag(command, "on") == true;
                if (Tools.Count > 0) Ask("tools", ClaudeProtocol.ToolsChanged);
                return true;
            case "setConsult":
                if (consult.Set(ConsultOf(command)) && Tools.Count > 0) Ask("tools", ClaudeProtocol.ToolsChanged);
                return true;
            case "stopConsult":
                consult.StopRun();
                return true;
            case "advisers":
            case "adviserModels":
            case "tryAdviser":
            case "saveOwnAdvisers":
                var about = command.Clone();
                background.Run(folder => advisers.Answer(about, folder));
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
                if (panel == "mcp_status")
                    background.Run(McpProblems);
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
            case "checkSetup":
                background.RunAnywhere(() => new SetupCheck().Look().ToJsonString());
                return true;
            case "checkUpdate":
                if (locate() is { } claude)
                    background.Run(_ => Update(claude));
                return true;
            default:
                return false;
        }
    }

    private bool Look(JsonElement command)
    {
        switch (Text(command, "kind"))
        {
            case "listSessions":
                var archived = Flag(command, "archived") == true;
                sessions.List(archived);
                return true;
            case "searchSessions":
                sessions.Search(Text(command, "query") ?? "", Flag(command, "archived") == true);
                return true;
            case "sessionAction":
                sessions.Run(command);
                return true;
            case "title":
                var titled = Text(command, "id") ?? "";
                background.Run(folder => Title(folder, titled));
                return true;
            case "changes":
                var reviewed = Text(command, "id") ?? "";
                background.Run(_ => ChangeList(reviewed));
                return true;
            case "turnChanges":
                string of = Text(command, "id") ?? "", prompt = Text(command, "prompt") ?? "";
                var next = Text(command, "next");
                background.Run(folder => TurnChangeList(folder, of, prompt, next));
                return true;
            case "history":
                var session = Text(command, "id") ?? "";
                background.Run(folder => History(folder, session));
                return true;
            case "files":
                var query = Text(command, "query") ?? "";
                background.Run(folder => FileList(folder, query));
                return true;
            case "findPaths":
                var request = Number(command, "request");
                var written = Texts(command, "paths").ToList();
                background.Run(folder => FilesAt(folder, request, written));
                return true;
            case "gitItems":
                background.Run(GitItems);
                return true;
            case "gitAsk":
                var wish = Text(command, "action") ?? "";
                background.Run(folder => GitAsked(folder, wish));
                return true;
            default:
                return false;
        }
    }

    private void Start(JsonElement command)
    {
        saveAll = Flag(command, "saveAll") == true;
        readsDebugger = Flag(command, "readDebugger") == true;
        consult.Set(ConsultOf(command));
        var options = new StartOptions
        {
            Suggestions = Flag(command, "suggestions") != false,
            ResumeId = Text(command, "resume"),
            Fork = Flag(command, "fork") == true,
            Model = Text(command, "model"),
            Effort = Text(command, "effort"),
            Mode = Text(command, "mode"),
            Browser = Flag(command, "browser") == true,
        };
        var rewindTo = Text(command, "rewindTo");
        var reopened = Flag(command, "reopened") == true;
        var switchOnFlag = Flag(command, "switchOnFlag");
        if (options.ResumeId is { } resume && Folder is { } folder && (reopened || rewindTo != null))
            _ = StartAfterLookupAsync(options, folder, resume, rewindTo, reopened, switchOnFlag);
        else
            Start(options, switchOnFlag);
    }

    private async Task StartAfterLookupAsync(StartOptions options, string folder, string resume, string? rewindTo, bool reopened, bool? switchOnFlag)
    {
        Stop();
        var current = run;
        early = new ConcurrentQueue<string>();
        string? problem = null;
        try
        {
            await Task.Run(() =>
            {
                if (reopened) options.Mode = Reopened(store.LastMode(folder, resume), options.Mode);
                if (rewindTo != null) options.ResumeAt = store.MessageBefore(folder, resume, rewindTo);
            });
            if (rewindTo != null && options.ResumeAt == null) problem = "That message was not found in the session, so the conversation was not rewound.";
        }
        catch (Exception error) when (BackgroundWork.IsExpected(error))
        {
            problem = error.Message;
        }
        if (current != Volatile.Read(ref run)) return;
        if (Folder != folder)
        {
            Stop();
            return;
        }
        if (problem != null)
        {
            Stop();
            FailStart(problem);
            return;
        }
        try
        {
            Start(options, switchOnFlag);
        }
        catch (ArgumentException error)
        {
            background.Fail(error.Message);
        }
    }

    private static string? Reopened(string? used, string? preferred) =>
        used == null || used == preferred && ClaudeProtocol.Modes.Contains(used) ? preferred
        : used == "plan" || used == "default" ? used
        : preferred == null ? null : "default";

    private void Start(StartOptions options, bool? switchOnFlag)
    {
        var waiting = early;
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
        if (options.ResumeId is { } resumed && !options.Fork) sessions.Claim(resumed, () => current == Volatile.Read(ref run));
        var tools = Tools.Count > 0 ? Tools.Append(consult.Tool).ToList() : Tools;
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
        while (waiting != null && waiting.TryDequeue(out var line)) Say(line);
    }

    private void FailStart(string error)
    {
        post(new JsonObject { ["kind"] = "started", ["run"] = run }.ToJsonString());
        Exited(run, -1, error);
    }

    private void Received(int from, ToolServer tools, string line)
    {
        if (from != Volatile.Read(ref run) || line[0] != '{')
            return;
        if (
            line.Contains("\"subtype\":\"init\"")
            && SessionStore.TryParse(line, out var init)
            && Text(init, "type") == "system"
            && Text(init, "session_id") is { } session
        )
            sessions.Claim(session, () => from == Volatile.Read(ref run));
        if (line.Contains("\"type\":\"result\"") && SessionStore.TryParse(line, out var end) && Text(end, "type") == "result")
        {
            edited.Clear();
            consult.TurnEnded();
        }
        else if (line.Contains("\"type\":\"user\"")) consult.Heard(line);
        var shown = line.Contains("\"control_") ? Control(from, tools, line) : line;
        if (shown != null) post($"{{\"kind\":\"cli\",\"run\":{from},\"event\":{shown}}}");
    }

    private string? Control(int from, ToolServer tools, string line)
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
                if (message["request"]?["input"] is JsonObject about && message["request"]!["subtype"]?.ToString() == "hook_callback") Compare(from, about);
                if (message["request"] is JsonObject asked && tools.Handle(id, asked)) return null;
                if (message["request"] is JsonObject body && PermissionRequests.Supports(body)) return Added(from, id, body) ? line : null;
                process?.Send(ClaudeProtocol.Refuse(id, "Not supported by this client."));
                return null;
            case "control_cancel_request":
                requests.Remove(id);
                tools.Cancel(id);
                return line;
            case "control_response":
                if (message["response"] is not JsonObject response) return message.ToJsonString();
                if (LeavesOutCommands(response)) Ask("commandChanges", ClaudeProtocol.ReportCommandChanges);
                KeepPrivate(response);
                return message.ToJsonString();
            default:
                return line;
        }
    }

    private void Compare(int from, JsonObject about)
    {
        if (SaveHook.Changes(about) is not { } path) return;
        string? other;
        lock (gate)
        {
            if (from != run) return;
            other = edited.Add(path);
        }
        if (other == null) return;
        var tool = about["tool_use_id"]?.ToString();
        post(new JsonObject { ["kind"] = "sameFile", ["run"] = from, ["tool"] = tool, ["path"] = path, ["chat"] = other }.ToJsonString());
    }

    private static bool LeavesOutCommands(JsonObject response) =>
        response["request_id"]?.ToString().StartsWith("settings-", StringComparison.Ordinal) == true
        && response["response"]?["effective"] is JsonObject effective && effective["bashEditDiffEnabled"] == null;

    private static void KeepPrivate(JsonObject response)
    {
        var asked = response["request_id"]?.ToString() ?? "";
        var answer = response["response"] as JsonObject;
        if (asked.StartsWith("mcp_status-", StringComparison.Ordinal) && answer?["mcpServers"] is JsonArray servers)
            foreach (var server in servers.OfType<JsonObject>()) server.Remove("config");
        if (!asked.StartsWith("settings-", StringComparison.Ordinal) || answer == null) return;
        var effective = answer["effective"] as JsonObject;
        response["response"] = new JsonObject
        {
            ["applied"] = answer["applied"]?.DeepClone(),
            ["switchOnFlag"] = effective?["switchModelsOnFlag"]?.DeepClone(),
            ["outputStyle"] = effective?["outputStyle"]?.DeepClone(),
        };
    }

    private bool Added(int from, string id, JsonObject body)
    {
        lock (gate)
        {
            if (from != run) return false;
            requests.Add(id, body);
            return true;
        }
    }

    private void Exited(int from, int code, string error)
    {
        lock (gate)
        {
            if (from != run) return;
            sessions.Free();
            requests.Clear();
            edited.Clear();
        }
        post(new JsonObject { ["kind"] = "exit", ["run"] = from, ["code"] = code, ["error"] = error }.ToJsonString());
    }

    private void Ask(string name, Func<string, string> build) =>
        Say(build($"{name}-{Interlocked.Increment(ref request)}"));

    private void Say(string line)
    {
        if (early is { } waiting) waiting.Enqueue(line);
        else process?.Send(line);
    }

    private Action<string, Func<string, string>> AskLater()
    {
        var started = Volatile.Read(ref run);
        return (name, build) =>
        {
            if (started == Volatile.Read(ref run)) Ask(name, build);
        };
    }

    private string Executable() => locate() ?? throw new IOException("The claude command was not found.");

    private static async Task<bool> Finished(Task ending, TimeSpan limit)
    {
        using (var timer = new CancellationTokenSource())
        {
            var first = await Task.WhenAny(ending, Task.Delay(limit, timer.Token)).ConfigureAwait(false);
            timer.Cancel();
            return first == ending;
        }
    }

    private static JsonElement? ConsultOf(JsonElement command) =>
        command.TryGetProperty("consult", out var settings) && settings.ValueKind == JsonValueKind.Object ? settings : (JsonElement?)null;

    private static IEnumerable<string?> Pasted(JsonElement command) =>
        command.TryGetProperty("pasted", out var texts) && texts.ValueKind == JsonValueKind.Array
            ? texts.EnumerateArray().Where(t => t.ValueKind == JsonValueKind.String).Select(t => t.GetString())
            : Array.Empty<string>();

    private static IReadOnlyCollection<ImageAttachment> Images(JsonElement command)
    {
        if (!command.TryGetProperty("images", out var images) || images.ValueKind != JsonValueKind.Array) return Array.Empty<ImageAttachment>();
        return images.EnumerateArray()
            .Where(i => i.ValueKind == JsonValueKind.Object && ImageTypes.Contains(Text(i, "mediaType") ?? "") && Text(i, "data") != null)
            .Take(MaxImages)
            .Select(i => new ImageAttachment(Text(i, "mediaType")!, Text(i, "data")!))
            .ToList();
    }

    private string History(string folder, string session)
    {
        IReadOnlyList<string> records = Array.Empty<string>();
        try
        {
            records = store.Transcript(folder, session);
        }
        catch (Exception error) when (BackgroundWork.IsExpected(error))
        {
            background.Fail(error.Message);
        }
        var first = records.Count;
        var size = 0;
        while (first > 0 && size + records[first - 1].Length <= MaxHistory) size += records[--first].Length;
        var partial = first > 0 ? "true" : "false";
        var shown = string.Join(",", records.Skip(first));
        return $"{{\"kind\":\"history\",\"id\":{JsonSerializer.Serialize(session)},\"partial\":{partial},\"records\":[{shown}]}}";
    }

    private string McpProblems(string folder) =>
        new JsonObject { ["kind"] = "mcpProblems", ["items"] = McpServers.Problems(folder, store.AccountFile) }.ToJsonString();

    private string? Update(string claude) =>
        updates.Check(claude) is { } found
            ? new JsonObject { ["kind"] = "update", ["current"] = found.Current, ["newer"] = found.Newer }.ToJsonString()
            : null;

    private string? Title(string folder, string session) =>
        store.Title(folder, session) is { } name ? new JsonObject { ["kind"] = "title", ["id"] = session, ["title"] = name }.ToJsonString() : null;

    private string ChangeList(string session)
    {
        var items = Changes(session).Select(c => new JsonObject { ["path"] = c.Path, ["added"] = c.Added, ["removed"] = c.Removed });
        return new JsonObject { ["kind"] = "changes", ["id"] = session, ["items"] = ListOf(items) }.ToJsonString();
    }

    private string TurnChangeList(string folder, string session, string prompt, string? next)
    {
        var turn = store.Turn(folder, session, prompt, next);
        var others = OtherChanges.InTurn(turn, store.Subagents(folder, session, turn)).Select(c => new JsonObject
        {
            ["path"] = c.Path,
            ["subagent"] = c.BySubagent,
            ["created"] = c.Created,
            ["deleted"] = c.Deleted,
            ["added"] = c.Added,
            ["removed"] = c.Removed,
            ["parts"] = PartList(c.Parts),
        });
        var items = FileChanges.InTurn(folder, turn, store.Backups(folder, session)).Select(c => new JsonObject
        {
            ["path"] = c.Change.Path,
            ["added"] = c.Change.Added,
            ["removed"] = c.Change.Removed,
            ["created"] = c.Created,
            ["note"] = c.Note,
            ["parts"] = PartList(c.Parts),
        });
        return new JsonObject
        {
            ["kind"] = "turnChanges",
            ["id"] = session,
            ["prompt"] = prompt,
            ["items"] = ListOf(items),
            ["others"] = ListOf(others),
        }.ToJsonString();
    }

    private static JsonArray PartList(IEnumerable<ChangePart> parts) => ListOf(parts.Select(p => new JsonObject
    {
        ["oldStart"] = p.OldStart,
        ["newStart"] = p.NewStart,
        ["lines"] = ListOf(p.Lines.Select(line => JsonValue.Create(line))),
        ["more"] = p.More,
        ["undone"] = p.Undone,
    }));

    private string FileList(string folder, string query)
    {
        var items = files.Find(folder, query).Select(file => JsonValue.Create(file));
        return new JsonObject { ["kind"] = "files", ["query"] = query, ["items"] = ListOf(items) }.ToJsonString();
    }

    private string FilesAt(string folder, int request, List<string> paths)
    {
        var found = new JsonObject();
        foreach (var file in files.Locate(folder, paths)) found[file.Key] = file.Value;
        return new JsonObject { ["kind"] = "paths", ["request"] = request, ["files"] = found }.ToJsonString();
    }

    private static string? GitItems(string folder)
    {
        try
        {
            var items = GitChanges.Open(folder, ClaudeLocator.FindGit()).Items().Select(Node);
            return new JsonObject { ["kind"] = "gitItems", ["items"] = ListOf(items) }.ToJsonString();
        }
        catch (IOException)
        {
            return null;
        }
    }

    private string GitAsked(string folder, string action)
    {
        var git = GitChanges.Open(folder, ClaudeLocator.FindGit());
        if (SaveFiles?.Invoke(git.Contains, CancellationToken.None).GetAwaiter().GetResult() is { } problem) throw new IOException(problem);
        var item = git.Uncommitted() ?? throw new IOException($"{git.Root} has no uncommitted changes.");
        return new JsonObject { ["kind"] = "gitAsked", ["action"] = action, ["item"] = Node(item) }.ToJsonString();
    }

    private static JsonObject Node(GitItem item) =>
        new JsonObject { ["type"] = item.Kind, ["name"] = item.Name, ["detail"] = item.Detail, ["text"] = item.Text };
}
