using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

internal sealed class SessionActions
{
    private static readonly ConcurrentDictionary<SessionActions, string> Open = new ConcurrentDictionary<SessionActions, string>();
    private static readonly object Gate = new object();
    private const int ShortestSearch = 3;
    private readonly SessionStore store;
    private readonly SessionFiles sessions;
    private readonly BackgroundWork background;
    private readonly Action<string> rename;
    private CancellationTokenSource? searching;

    public SessionActions(SessionStore store, BackgroundWork background, Action<string> rename)
    {
        this.store = store;
        this.background = background;
        this.rename = rename;
        sessions = new SessionFiles(store);
    }

    public string? Current => Open.TryGetValue(this, out var session) ? session : null;

    public void Claim(string session, Func<bool> wanted)
    {
        lock (Gate)
            if (wanted()) Open[this] = session;
    }

    public void Free()
    {
        lock (Gate) Open.TryRemove(this, out _);
    }

    public void Run(JsonElement command)
    {
        var action = SessionAction.From(command);
        background.Run(folder => Act(folder, action));
    }

    public string Listed(string folder, bool archived) =>
        new JsonObject
        {
            ["kind"] = "sessions",
            ["archived"] = archived,
            ["items"] = new JsonArray(store.List(folder, archived).Select(Item).ToArray<JsonNode?>()),
        }.ToJsonString();

    public void Search(string query, bool archived)
    {
        var mine = new CancellationTokenSource();
        Interlocked.Exchange(ref searching, mine)?.Cancel();
        if (query.Trim().Length < ShortestSearch) return;
        background.Run(folder =>
        {
            try
            {
                store.Search(folder, query, archived, (match, left) => background.Post(folder, Matched(query, archived, match, left)), mine.Token);
            }
            catch (OperationCanceledException)
            {
            }
            return null;
        });
    }

    private static string Matched(string query, bool archived, SessionMatch? match, int left) =>
        new JsonObject
        {
            ["kind"] = "sessionMatch",
            ["query"] = query,
            ["archived"] = archived,
            ["left"] = left,
            ["item"] = match == null ? null : new JsonObject
            {
                ["id"] = match.Session.Id,
                ["message"] = match.Message,
                ["text"] = match.Text,
                ["count"] = match.Count,
            },
        }.ToJsonString();

    public string? PathOf(string? folder, string id, bool archived)
    {
        try
        {
            return folder != null ? sessions.PathOf(folder, id, archived) : null;
        }
        catch (InvalidOperationException error)
        {
            background.Fail(error.Message);
            return null;
        }
    }

    public void Export(string id, bool archived, string target) =>
        background.Run(folder =>
        {
            sessions.Export(folder, id, archived, target);
            return new JsonObject
            {
                ["kind"] = "sessionDone",
                ["action"] = "export",
                ["done"] = new JsonArray(id),
                ["failed"] = new JsonArray(),
            }.ToJsonString();
        });

    public void Import(IReadOnlyList<string> files) =>
        background.Run(folder =>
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
                catch (Exception error) when (BackgroundWork.IsExpected(error))
                {
                    problem = error.Message;
                }
                if (problem == null) done.Add(Path.GetFileNameWithoutExtension(file));
                else failed.Add(new JsonObject { ["id"] = Path.GetFileName(file), ["text"] = problem });
            }
            background.Post(folder, Listed(folder, false));
            return new JsonObject { ["kind"] = "sessionDone", ["action"] = "import", ["done"] = done, ["failed"] = failed }.ToJsonString();
        });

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
            catch (Exception error) when (BackgroundWork.IsExpected(error))
            {
                failed.Add(new JsonObject { ["id"] = id, ["text"] = error.Message });
            }
        background.Post(folder, Listed(folder, action.Archived));
        return new JsonObject { ["kind"] = "sessionDone", ["action"] = action.Name, ["done"] = done, ["failed"] = failed }.ToJsonString();
    }

    private void Act(string folder, SessionAction action, string id, string version)
    {
        if (action.Name == "rename" && Current == id)
        {
            rename(action.Title);
            return;
        }
        lock (Gate)
        {
            if (Open.Values.Contains(id)) throw new InvalidOperationException("This session is open in a chat. Close it there first.");
            if (action.Name == "rename") sessions.Rename(folder, id, action.Title, action.Archived);
            else if (action.Name == "delete") sessions.Delete(folder, id, version, action.Archived);
            else if (action.Name == "archive" || action.Name == "unarchive") sessions.Move(folder, id, action.Name == "archive");
            else throw new ArgumentException("Unknown action.");
        }
    }

    private static JsonNode Item(SessionInfo session) =>
        new JsonObject
        {
            ["id"] = session.Id,
            ["title"] = session.Title,
            ["modified"] = new DateTimeOffset(session.Modified).ToUnixTimeMilliseconds(),
            ["version"] = session.Version,
        };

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
}
