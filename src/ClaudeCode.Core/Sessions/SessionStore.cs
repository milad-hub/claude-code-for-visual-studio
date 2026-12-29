using System;
using System.Buffers;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;

namespace ClaudeCode.Core;

public sealed class SessionInfo
{
    public SessionInfo(string id, string title, DateTime modified, string version = "")
    {
        Version = version;
        Id = id;
        Title = title;
        Modified = modified;
    }

    public string Id { get; }
    public string Title { get; }
    public DateTime Modified { get; }
    public string Version { get; }
}

public sealed class SessionStore
{
    private sealed class Record
    {
        public Record(string line, string? parent, bool shown, string? message, string? source, string? sent)
        {
            Line = line;
            Parent = parent;
            Shown = shown;
            Message = message;
            Source = source;
            Sent = sent;
        }

        public string Line { get; }
        public string? Parent { get; }
        public bool Shown { get; }
        public string? Message { get; }
        public string? Source { get; }
        public string? Sent { get; }
    }

    private const int HeadSize = 256 * 1024;
    private const int TailSize = 512 * 1024;
    private const int MaxModeSearch = 64 * 1024 * 1024;
    private const int MaxEncodedName = 200;
    private static readonly string[] AttachedFiles = { "<attached_files>", "<consult_request " };
    private static readonly Regex Uuid = new Regex(@"\A[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    private static readonly Regex BackupName = new Regex(@"\A[0-9a-f]+@v[0-9]+\z", RegexOptions.CultureInvariant);
    private readonly string projects;
    private readonly ConcurrentDictionary<string, Dictionary<string, (string Version, SessionInfo? Info)>> described = new();

    public SessionStore(string? configFolder = null)
    {
        Config = configFolder ?? DefaultConfigFolder();
        projects = Path.Combine(Config, "projects");
        Archive = Path.Combine(Config, "agent-session-archive");
        AccountFile = configFolder == null ? FolderTrust.DefaultAccountFile() : Path.Combine(configFolder, ".claude.json");
    }

    internal string Config { get; }
    internal string Archive { get; }
    internal string AccountFile { get; }
    internal string Projects => projects;

    internal static string Version(FileInfo file) => $"{file.LastWriteTimeUtc.Ticks}:{file.Length}";

    public static string DefaultConfigFolder()
    {
        var custom = Environment.GetEnvironmentVariable("CLAUDE_CONFIG_DIR");
        return string.IsNullOrEmpty(custom) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude") : custom!;
    }

    public static bool IsSessionId(string value) => Uuid.IsMatch(value);

    public bool Has(string folder, string id) =>
        Place(folder, id) is { } place && (place == folder || Directory.Exists(place));

    public string? Place(string home, string id, bool archived = false) =>
        IsSessionId(id)
            ? Places(home, archived).FirstOrDefault(place => ProjectFolder(place, archived) is { } project && File.Exists(Path.Combine(project, id + ".jsonl")))
            : null;

    public IReadOnlyList<string> Places(string home, bool archived = false)
    {
        if (Worktrees.NameOf(home) != null) return new[] { home };
        var repository = Worktrees.Repository(home);
        var there = Worktrees.Of(repository);
        var known = new HashSet<string>(there.Select(EncodeFolder), StringComparer.OrdinalIgnoreCase);
        var start = EncodeFolder(Worktrees.Folder(repository, ""));
        var all = archived ? Archive : projects;
        var gone = Directory.Exists(all) && start.Length < MaxEncodedName
            ? Directory.EnumerateDirectories(all, start + "?*").Select(Path.GetFileName)
                .Where(name => name!.Length <= MaxEncodedName && !known.Contains(name))
                .Select(name => Worktrees.Folder(repository, name!.Substring(start.Length)))
            : Array.Empty<string>();
        return new[] { home }.Concat(there.Concat(gone).Where(place => !place.Equals(home, StringComparison.OrdinalIgnoreCase))).ToArray();
    }

    public static string EncodeFolder(string folder) => Regex.Replace(folder, "[^a-zA-Z0-9]", "-");

    public IReadOnlyList<SessionInfo> List(string folder, bool archived = false)
    {
        var project = ProjectFolder(folder, archived);
        if (project == null) return Array.Empty<SessionInfo>();
        described.TryGetValue(project, out var before);
        var sessions = new DirectoryInfo(project).EnumerateFiles("*.jsonl")
            .Where(f => IsSessionId(Path.GetFileNameWithoutExtension(f.Name)))
            .OrderByDescending(f => f.LastWriteTimeUtc)
            .Select(f => (Id: Path.GetFileNameWithoutExtension(f.Name), Found: Known(before, f) ?? Describe(f)))
            .ToList();
        described[project] = sessions.Where(s => s.Found != null).ToDictionary(s => s.Id, s => s.Found!.Value);
        return sessions.Select(s => s.Found?.Info).OfType<SessionInfo>().ToList();
    }

    public void Search(string folder, string query, bool archived, Action<SessionMatch?, int> found, CancellationToken cancel)
    {
        var search = new SessionSearch(query);
        var left = Places(folder, archived).SelectMany(place => List(place, archived).Select(session => (Place: place, Session: session))).ToArray();
        for (var i = 0; i < left.Length; i++)
        {
            SessionMatch? match = null;
            try
            {
                match = search.In(left[i].Session, Path.Combine(ProjectFolder(left[i].Place, archived) ?? "", left[i].Session.Id + ".jsonl"), cancel);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
            }
            cancel.ThrowIfCancellationRequested();
            found(match, left.Length - i - 1);
        }
        if (left.Length == 0) found(null, 0);
    }

    private static (string Version, SessionInfo? Info)? Known(Dictionary<string, (string Version, SessionInfo? Info)>? before, FileInfo file) =>
        before != null && before.TryGetValue(Path.GetFileNameWithoutExtension(file.Name), out var same) && same.Version == Version(file) ? same : null;

    public string? Title(string folder, string id)
    {
        var project = ProjectFolder(folder);
        if (project == null || !IsSessionId(id)) return null;
        var file = new FileInfo(Path.Combine(project, id + ".jsonl"));
        return file.Exists ? Describe(file)?.Info?.Title : null;
    }

    public IReadOnlyList<string> Transcript(string folder, string id)
    {
        var records = Records(folder, id, out var last);
        var chain = new List<string>();
        var seen = new HashSet<string>();
        while (last != null && seen.Add(last) && records.TryGetValue(last, out var current))
        {
            if (current.Shown) chain.Add(last);
            last = current.Parent;
        }
        chain.Reverse();
        var aside = records.Where(r => r.Value.Shown && !seen.Contains(r.Key)).ToList();
        var results = aside.ToLookup(r => r.Value.Source, r => r.Value.Line);
        var siblings = aside.ToLookup(r => r.Value.Message, r => r.Key);
        var ends = chain.Where(id => records[id].Message != null).GroupBy(id => records[id].Message).ToDictionary(g => g.Last(), g => g.Key);
        var lines = new List<string>();
        foreach (var step in chain)
        {
            lines.Add(records[step].Line);
            lines.AddRange(results[step]);
            if (!ends.TryGetValue(step, out var message)) continue;
            foreach (var sibling in siblings[message])
            {
                lines.Add(records[sibling].Line);
                lines.AddRange(results[sibling]);
            }
        }
        return lines;
    }

    public IReadOnlyList<string> Turn(string folder, string id, string prompt, string? next)
    {
        var records = Transcript(folder, id);
        bool Is(string line, string? wanted) =>
            wanted != null
            && line.Contains(wanted)
            && TryParse(line, out var record)
            && (
                Text(record, "uuid") == wanted
                || record.TryGetProperty("attachment", out var queued) && queued.ValueKind == JsonValueKind.Object && Text(queued, "source_uuid") == wanted
            );
        return records.SkipWhile(line => !Is(line, prompt)).Skip(1).TakeWhile(line => !Is(line, next)).ToList();
    }

    public IReadOnlyList<string> Subagents(string folder, string id, IReadOnlyList<string> records)
    {
        var found = new List<string>();
        var project = ProjectFolder(folder);
        if (project == null || !IsSessionId(id)) return found;
        var place = Path.Combine(project, id, "subagents");
        if (!Directory.Exists(place)) return found;
        var waiting = Directory.GetFiles(place, "agent-*.meta.json")
            .Select(file => (File: file, Call: CallOf(file)))
            .Where(agent => agent.Call != null)
            .ToList();
        for (var calls = records; calls.Count > 0 && waiting.Count > 0;)
        {
            var started = waiting.Where(agent => calls.Any(line => line.Contains(agent.Call!))).ToList();
            waiting = waiting.Except(started).ToList();
            calls = started.Select(agent => agent.File.Replace(".meta.json", ".jsonl")).Where(File.Exists).SelectMany(Lines).ToList();
            found.AddRange(calls);
        }
        return found;
    }

    private static string? CallOf(string file) =>
        TryParse(string.Join(" ", Lines(file)), out var about) && Text(about, "toolUseId") is { } tool ? $"\"id\":\"{tool}\"" : null;

    private static List<string> Lines(string file)
    {
        var lines = new List<string>();
        using (var reader = new StreamReader(Open(file), Encoding.UTF8))
            while (reader.ReadLine() is { } line) lines.Add(line);
        return lines;
    }

    public IReadOnlyList<Backup> Backups(string folder, string id)
    {
        var found = new List<Backup>();
        var project = ProjectFolder(folder);
        if (project == null || !IsSessionId(id) || !File.Exists(Path.Combine(project, id + ".jsonl"))) return found;
        void Add(string path, JsonElement backup)
        {
            var name = Text(backup, "backupFileName");
            var full = ProjectFiles.OnDrive(Path.IsPathRooted(path) ? path : Path.Combine(folder, path));
            if (
                full == null
                || name != null && !BackupName.IsMatch(name)
                || !DateTimeOffset.TryParse(Text(backup, "backupTime"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var time)
            )
                return;
            found.Add(new Backup(full, time, name == null ? null : Path.Combine(Config, "file-history", id, name)));
        }
        using (var reader = new StreamReader(Open(Path.Combine(project, id + ".jsonl")), Encoding.UTF8))
            while (reader.ReadLine() is { } line)
            {
                if (!line.Contains("\"file-history-") || !TryParse(line, out var record))
                    continue;
                if (
                    Text(record, "type") == "file-history-delta"
                    && Text(record, "trackingPath") is { } tracked
                    && record.TryGetProperty("backup", out var one)
                    && one.ValueKind == JsonValueKind.Object
                )
                    Add(tracked, one);
                else if (
                    Text(record, "type") == "file-history-snapshot"
                    && record.TryGetProperty("snapshot", out var snapshot)
                    && snapshot.ValueKind == JsonValueKind.Object
                    && snapshot.TryGetProperty("trackedFileBackups", out var all)
                    && all.ValueKind == JsonValueKind.Object
                )
                    foreach (var file in all.EnumerateObject())
                        if (file.Value.ValueKind == JsonValueKind.Object) Add(file.Name, file.Value);
            }
        return found;
    }

    public string? LastMode(string folder, string id)
    {
        var project = ProjectFolder(folder);
        if (project == null || !IsSessionId(id)) return null;
        try
        {
            using (var stream = Open(Path.Combine(project, id + ".jsonl")))
                for (long size = TailSize; ; size *= 8)
                {
                    var count = (int)Math.Min(Math.Min(size, stream.Length), MaxModeSearch);
                    foreach (var line in Enumerable.Reverse(Read(stream, stream.Length - count, count).Split('\n')))
                        if (
                            line.Contains("\"permissionMode\"")
                            && TryParse(line, out var record)
                            && Text(record, "type") == "user"
                            && !Flag(record, "isSidechain")
                            && Text(record, "permissionMode") is { } mode
                        )
                            return mode;
                    if (count == stream.Length || count == MaxModeSearch) return null;
                }
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    public string? MessageBefore(string folder, string id, string prompt)
    {
        var records = Records(folder, id, out _);
        var seen = new HashSet<string>();
        var next = records.TryGetValue(prompt, out var start) ? start.Parent : records.Values.FirstOrDefault(r => r.Sent == prompt)?.Parent;
        while (next != null && seen.Add(next) && records.TryGetValue(next, out var current))
        {
            if (current.Shown) return next;
            next = current.Parent;
        }
        return null;
    }

    private Dictionary<string, Record> Records(string folder, string id, out string? last)
    {
        var records = new Dictionary<string, Record>();
        last = null;
        var project = ProjectFolder(folder);
        if (project == null || !IsSessionId(id)) return records;
        var file = Path.Combine(project, id + ".jsonl");
        if (!File.Exists(file)) return records;
        using (var reader = new StreamReader(Open(file), Encoding.UTF8))
            while (reader.ReadLine() is { } line)
            {
                if (!TryParse(line, out var record)) continue;
                var uuid = Text(record, "uuid");
                if (uuid == null || Flag(record, "isSidechain")) continue;
                var type = Text(record, "type");
                var queued = type == "attachment" && IsQueued(record);
                var boundary = type == "system" && Text(record, "subtype") == "compact_boundary";
                var message = queued || type == "user" || type == "assistant";
                var reply =
                    type == "assistant" && record.TryGetProperty("message", out var body) && body.ValueKind == JsonValueKind.Object ? Text(body, "id") : null;
                records[uuid] = new Record(
                    line,
                    Text(record, "parentUuid") ?? Text(record, "logicalParentUuid"),
                    (message || boundary) && !Flag(record, "isMeta"),
                    reply,
                    Text(record, "sourceToolAssistantUUID"),
                    queued ? Text(record.GetProperty("attachment"), "source_uuid") : null
                );
                if (message)
                    last = uuid;
            }
        return records;
    }

    internal string NewProjectFolder(string folder)
    {
        var name = EncodeFolder(Path.GetFullPath(folder).TrimEnd('\\', '/'));
        return name.Length <= MaxEncodedName ? Path.Combine(projects, name) : throw new InvalidOperationException("Start one session in this folder first.");
    }

    internal string? ProjectFolder(string folder, bool archived = false)
    {
        var projects = archived ? Archive : this.projects;
        if (!Directory.Exists(projects)) return null;
        var name = EncodeFolder(Path.GetFullPath(folder).TrimEnd('\\', '/'));
        if (name.Length <= MaxEncodedName)
        {
            var exact = Path.Combine(projects, name);
            return Directory.Exists(exact) ? exact : null;
        }
        var matches = Directory.GetDirectories(projects, name.Substring(0, MaxEncodedName) + "-*");
        return matches.Length == 1 ? matches[0] : null;
    }

    private static (string Version, SessionInfo? Info)? Describe(FileInfo file)
    {
        var buffer = ArrayPool<byte>.Shared.Rent(HeadSize + 1 + TailSize);
        try
        {
            var lines = new ReadOnlySpan<byte>(buffer, 0, Edges(file, buffer));
            var title = LastText(lines, "custom-title", "customTitle")
                ?? LastText(lines, "ai-title", "aiTitle")
                ?? LastText(lines, "last-prompt", "lastPrompt")?.Split(AttachedFiles, StringSplitOptions.None)[0].Trim();
            var version = Version(file);
            return (version, title == null ? null : new SessionInfo(Path.GetFileNameWithoutExtension(file.Name), title, file.LastWriteTimeUtc, version));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return null;
        }
        finally
        {
            ArrayPool<byte>.Shared.Return(buffer);
        }
    }

    private static int Edges(FileInfo file, byte[] buffer)
    {
        using (var stream = Open(file.FullName))
        {
            var length = stream.Length;
            if (length <= HeadSize + TailSize) return Fill(stream, buffer, 0, (int)length);
            var head = Fill(stream, buffer, 0, HeadSize);
            buffer[head++] = (byte)'\n';
            stream.Seek(length - TailSize, SeekOrigin.Begin);
            return head + Fill(stream, buffer, head, TailSize);
        }
    }

    private static string Read(Stream stream, long start, int count)
    {
        var buffer = new byte[count];
        stream.Seek(start, SeekOrigin.Begin);
        return Encoding.UTF8.GetString(buffer, 0, Fill(stream, buffer, 0, count));
    }

    private static int Fill(Stream stream, byte[] buffer, int start, int count)
    {
        var total = 0;
        for (int read; total < count && (read = stream.Read(buffer, start + total, count - total)) > 0; total += read) { }
        return total;
    }

    private static FileStream Open(string file) =>
        new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);

    private static string? LastText(ReadOnlySpan<byte> lines, string type, string field)
    {
        ReadOnlySpan<byte> marker = Encoding.UTF8.GetBytes($"\"type\":\"{type}\"");
        for (int found; (found = lines.LastIndexOf(marker)) >= 0;)
        {
            var start = lines.Slice(0, found).LastIndexOf((byte)'\n') + 1;
            var length = lines.Slice(start).IndexOf((byte)'\n');
            var line = length < 0 ? lines.Slice(start) : lines.Slice(start, length);
            if (TryParse(Encoding.UTF8.GetString(line.ToArray()), out var record) && Text(record, "type") == type) return Text(record, field);
            lines = lines.Slice(0, start);
        }
        return null;
    }

    internal static bool TryParse(string line, out JsonElement record)
    {
        record = default;
        try
        {
            using (var document = JsonDocument.Parse(line))
                record = document.RootElement.Clone();
            return record.ValueKind == JsonValueKind.Object;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static bool IsQueued(JsonElement record) =>
        record.TryGetProperty("attachment", out var attachment) && attachment.ValueKind == JsonValueKind.Object
        && Text(attachment, "type") == "queued_command" && Text(attachment, "commandMode") is "prompt" or "task-notification";

    private static string? Text(JsonElement record, string name) =>
        record.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && value.GetString() is { Length: > 0 } text ? text : null;

    private static bool Flag(JsonElement record, string name) =>
        record.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
}
