using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Parley.Core
{
    public sealed class SessionInfo
    {
        public SessionInfo(string id, string title, DateTime modified)
        {
            Id = id;
            Title = title;
            Modified = modified;
        }

        public string Id { get; }
        public string Title { get; }
        public DateTime Modified { get; }
    }

    public sealed class SessionStore
    {
        private const int HeadSize = 256 * 1024;
        private const int TailSize = 512 * 1024;
        private const int MaxEncodedName = 200;
        private static readonly Regex Uuid = new Regex(@"\A[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        private readonly string projects;

        public SessionStore(string? configFolder = null) =>
            projects = Path.Combine(configFolder ?? DefaultConfigFolder(), "projects");

        public static string DefaultConfigFolder()
        {
            var custom = Environment.GetEnvironmentVariable("CLAUDE_CONFIG_DIR");
            return string.IsNullOrEmpty(custom) ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".claude") : custom!;
        }

        public static bool IsSessionId(string value) => Uuid.IsMatch(value);

        public static string EncodeFolder(string folder) => Regex.Replace(folder, "[^a-zA-Z0-9]", "-");

        public IReadOnlyList<SessionInfo> List(string folder)
        {
            var project = ProjectFolder(folder);
            if (project == null) return Array.Empty<SessionInfo>();
            return new DirectoryInfo(project).EnumerateFiles("*.jsonl")
                .Where(f => IsSessionId(Path.GetFileNameWithoutExtension(f.Name)))
                .OrderByDescending(f => f.LastWriteTimeUtc)
                .Select(Describe)
                .OfType<SessionInfo>()
                .ToList();
        }

        public string? Title(string folder, string id)
        {
            var project = ProjectFolder(folder);
            if (project == null || !IsSessionId(id)) return null;
            var file = new FileInfo(Path.Combine(project, id + ".jsonl"));
            return file.Exists ? Describe(file)?.Title : null;
        }

        public IReadOnlyList<string> Transcript(string folder, string id)
        {
            var records = Records(folder, id, out var last);
            var chain = new List<string>();
            var seen = new HashSet<string>();
            while (last != null && seen.Add(last) && records.TryGetValue(last, out var current))
            {
                if (current.Shown) chain.Add(current.Line);
                last = current.Parent;
            }
            chain.Reverse();
            return chain;
        }

        public string? MessageBefore(string folder, string id, string prompt)
        {
            var records = Records(folder, id, out _);
            var seen = new HashSet<string>();
            var next = records.TryGetValue(prompt, out var start) ? start.Parent : null;
            while (next != null && seen.Add(next) && records.TryGetValue(next, out var current))
            {
                if (current.Shown) return next;
                next = current.Parent;
            }
            return null;
        }

        private Dictionary<string, (string Line, string? Parent, bool Shown)> Records(string folder, string id, out string? last)
        {
            var records = new Dictionary<string, (string Line, string? Parent, bool Shown)>();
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
                    var message = type == "user" || type == "assistant";
                    records[uuid] = (line, Text(record, "parentUuid") ?? Text(record, "logicalParentUuid"), message && !Flag(record, "isMeta"));
                    if (message) last = uuid;
                }
            return records;
        }

        private string? ProjectFolder(string folder)
        {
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

        private static SessionInfo? Describe(FileInfo file)
        {
            try
            {
                var lines = Edges(file);
                var title = LastText(lines, "custom-title", "customTitle") ?? LastText(lines, "ai-title", "aiTitle") ?? LastText(lines, "last-prompt", "lastPrompt");
                return title == null ? null : new SessionInfo(Path.GetFileNameWithoutExtension(file.Name), title, file.LastWriteTimeUtc);
            }
            catch (IOException)
            {
                return null;
            }
            catch (UnauthorizedAccessException)
            {
                return null;
            }
        }

        private static string[] Edges(FileInfo file)
        {
            using (var stream = Open(file.FullName))
            {
                var length = stream.Length;
                var text = length <= HeadSize + TailSize ? Read(stream, 0, (int)length) : Read(stream, 0, HeadSize) + "\n" + Read(stream, length - TailSize, TailSize);
                return text.Split('\n');
            }
        }

        private static string Read(Stream stream, long start, int count)
        {
            var buffer = new byte[count];
            stream.Seek(start, SeekOrigin.Begin);
            var total = 0;
            for (int read; total < count && (read = stream.Read(buffer, total, count - total)) > 0; total += read) { }
            return Encoding.UTF8.GetString(buffer, 0, total);
        }

        private static FileStream Open(string file) =>
            new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);

        private static string? LastText(string[] lines, string type, string field)
        {
            var marker = $"\"type\":\"{type}\"";
            for (var i = lines.Length - 1; i >= 0; i--)
                if (lines[i].Contains(marker) && TryParse(lines[i], out var record) && Text(record, "type") == type)
                    return Text(record, field);
            return null;
        }

        private static bool TryParse(string line, out JsonElement record)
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

        private static string? Text(JsonElement record, string name) =>
            record.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && value.GetString() is { Length: > 0 } text ? text : null;

        private static bool Flag(JsonElement record, string name) =>
            record.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
    }
}
