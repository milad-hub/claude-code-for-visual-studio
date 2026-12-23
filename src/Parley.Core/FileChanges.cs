using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Parley.Core
{
    public sealed class FileChange
    {
        public FileChange(string path, string before, string? after, int added = 0, int removed = 0)
        {
            Path = path;
            Before = before;
            After = after;
            Added = added;
            Removed = removed;
        }

        public string Path { get; }
        public string Before { get; }
        public string? After { get; }
        public int Added { get; }
        public int Removed { get; }
    }

    public static class FileChanges
    {
        private const long MaxSize = 4 * 1024 * 1024;
        private static readonly Regex PlanFile = new Regex(@"\\\.claude[^\\]*\\plans\\[^\\]+\.md$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        public static FileChange? Proposed(string tool, JsonObject input)
        {
            var path = LocalPath(Text(input["file_path"]));
            if (path == null) return null;
            var current = Read(path);
            if (current == null && File.Exists(path)) return null;
            var before = Lines(current ?? "");
            var after = Apply(tool, input, before);
            return after == null ? null : new FileChange(path, Like(current, before), Like(current, after));
        }

        public static IReadOnlyList<FileChange> InSession(IEnumerable<string> records)
        {
            var found = new Dictionary<string, (string Before, int Added, int Removed)>(StringComparer.OrdinalIgnoreCase);
            var order = new List<string>();
            var edits = records.Where(r => r.Contains("\"originalFile\"")).Select(r => JsonNode.Parse(r)).OfType<JsonObject>().OrderBy(r => Text(r["timestamp"]) ?? "", StringComparer.Ordinal);
            foreach (var line in edits)
            {
                if (!(line["toolUseResult"] is JsonObject result)) continue;
                var path = LocalPath(Text(result["filePath"]));
                var original = Text(result["originalFile"]) ?? (Text(result["type"]) == "create" ? "" : null);
                if (path == null || PlanFile.IsMatch(path)) continue;
                if (!found.TryGetValue(path, out var change))
                {
                    if (original == null) continue;
                    order.Add(path);
                    change = (original, 0, 0);
                }
                var (added, removed) = Count(result);
                found[path] = (change.Before, change.Added + added, change.Removed + removed);
            }
            var changes = new List<FileChange>();
            foreach (var path in order)
            {
                var (before, added, removed) = found[path];
                var exists = File.Exists(path);
                var current = Read(path);
                if (exists && current == null) continue;
                if (Lines(current ?? "") != Lines(before)) changes.Add(new FileChange(path, Like(current, Lines(before)), exists ? null : "", added, removed));
            }
            return changes;
        }

        private static string? Apply(string tool, JsonObject input, string text)
        {
            if (tool == "Write") return Text(input["content"]) is { } content ? Lines(content) : null;
            if (tool == "Edit") return Replace(text, input);
            if (tool != "MultiEdit" || !(input["edits"] is JsonArray edits)) return null;
            string? result = text;
            foreach (var edit in edits) result = result != null && edit is JsonObject one ? Replace(result, one) : null;
            return result;
        }

        private static string? Replace(string text, JsonObject edit)
        {
            if (!(Text(edit["old_string"]) is { } raw) || !(Text(edit["new_string"]) is { } added)) return null;
            string old = Lines(raw), fresh = Lines(added);
            if (old.Length == 0) return text.Length == 0 ? fresh : null;
            var at = text.IndexOf(old, StringComparison.Ordinal);
            if (at < 0) return null;
            return edit["replace_all"] is JsonValue all && all.TryGetValue<bool>(out var every) && every ? text.Replace(old, fresh) : text.Substring(0, at) + fresh + text.Substring(at + old.Length);
        }

        private static (int Added, int Removed) Count(JsonObject result)
        {
            if (result["structuredPatch"] is JsonArray patch && patch.Count > 0)
            {
                var lines = patch.OfType<JsonObject>().SelectMany(h => h["lines"] as JsonArray ?? new JsonArray()).Select(l => Text(l) ?? "").ToList();
                return (lines.Count(l => l.StartsWith("+", StringComparison.Ordinal)), lines.Count(l => l.StartsWith("-", StringComparison.Ordinal)));
            }
            var content = Text(result["type"]) == "create" ? Lines(Text(result["content"]) ?? "").TrimEnd('\n') : "";
            return (content.Length == 0 ? 0 : content.Split('\n').Length, 0);
        }

        private static string? LocalPath(string? path)
        {
            try
            {
                var local = path?.Replace('/', '\\');
                return local == null || local.StartsWith(@"\\", StringComparison.Ordinal) || !Path.IsPathRooted(local) ? null : Path.GetFullPath(local);
            }
            catch (Exception error) when (error is ArgumentException || error is NotSupportedException || error is PathTooLongException)
            {
                return null;
            }
        }

        private static string? Read(string path)
        {
            if (!File.Exists(path) || new FileInfo(path).Length > MaxSize) return null;
            using (var reader = new StreamReader(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete), Encoding.UTF8))
                return reader.ReadToEnd();
        }

        private static string Lines(string text) => text.Replace("\r\n", "\n");

        private static string Like(string? current, string text) => current != null && current.Contains("\r\n") ? text.Replace("\n", "\r\n") : text;

        private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    }
}
