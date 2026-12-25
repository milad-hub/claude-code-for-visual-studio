using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core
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
        public bool Editable => After != null && Before.IndexOf('\uFFFD') < 0;
    }

    public static class FileChanges
    {
        private const long MaxSize = 4 * 1024 * 1024;
        private static readonly Regex PlanFile = new Regex(@"\\\.claude[^\\]*\\plans\\[^\\]+\.md$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        public static FileChange? Proposed(string tool, JsonObject input)
        {
            var path = ProjectFiles.OnDrive(Text(input["file_path"]));
            if (path == null) return null;
            var current = Read(path);
            if (current == null && File.Exists(path)) return null;
            var before = Lines(current ?? "");
            var after = Apply(tool, input, before);
            return after == null ? null : new FileChange(path, Like(current, before), Like(current, after));
        }

        public static JsonObject Changed(string tool, JsonObject input, FileChange shown, string text)
        {
            var name = System.IO.Path.GetFileName(shown.Path);
            string before = Lines(shown.Before), after = Lines(text);
            var exists = File.Exists(shown.Path);
            var current = Read(shown.Path);
            if (exists && current == null || Lines(current ?? "") != before) throw new InvalidOperationException($"{name} changed after this proposal opened, so nothing was written. Answer No, or close the diff to use Claude's edit.");
            if (!shown.Editable) throw new InvalidOperationException($"{name} cannot be changed here, so nothing was written.");
            if (after == before && exists) throw new InvalidOperationException($"Nothing is left of this change to {name}. Answer No instead.");
            var changed = (JsonObject)input.DeepClone();
            var edit = new JsonObject { ["old_string"] = before, ["new_string"] = after };
            switch (tool)
            {
                case "Write":
                    changed["content"] = (Text(input["content"]) ?? "").Contains("\r\n") ? after.Replace("\n", "\r\n") : after;
                    return changed;
                case "Edit":
                    foreach (var field in edit) changed[field.Key] = field.Value!.DeepClone();
                    changed.Remove("replace_all");
                    return changed;
                case "MultiEdit":
                    changed["edits"] = new JsonArray(edit);
                    return changed;
                default:
                    throw new InvalidOperationException("Only edits can be changed.");
            }
        }

        public static JsonObject? Picked(string tool, JsonObject input, string text)
        {
            if (tool != "Edit" || input["replace_all"] is JsonValue all && all.TryGetValue<bool>(out var every) && every || Text(input["old_string"]) == null || Text(input["new_string"]) == null) return null;
            var picked = (JsonObject)input.DeepClone();
            picked["new_string"] = text;
            return picked;
        }

        public static bool Same(string one, string other) => Lines(one) == Lines(other);

        public static IReadOnlyList<FileChange> InSession(IEnumerable<string> records)
        {
            var found = new Dictionary<string, (string Before, int Added, int Removed)>(StringComparer.OrdinalIgnoreCase);
            var order = new List<string>();
            foreach (var (path, original, result, _) in Edits(records))
            {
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

        public static IReadOnlyList<TurnChange> InTurn(string folder, IEnumerable<string> records, IReadOnlyList<Backup> backups) =>
            Edits(records).GroupBy(e => e.Path, StringComparer.OrdinalIgnoreCase).Select(g => InTurn(folder, g.Key, g.ToList(), backups)).OfType<TurnChange>().ToList();

        private static TurnChange? InTurn(string folder, string path, List<(string Path, string? Original, JsonObject Result, DateTimeOffset Time)> edits, IReadOnlyList<Backup> backups)
        {
            var before = edits[0].Original is { } first ? Clean(first) : null;
            string? left = before;
            var mixed = false;
            int added = 0, removed = 0;
            foreach (var (_, text, result, _) in edits)
            {
                mixed |= text == null || left != Clean(text);
                left = Left(text, result);
                var count = Count(result);
                added += count.Added;
                removed += count.Removed;
            }
            if (before != null && before == left && !mixed) return null;
            var created = Text(edits[0].Result["type"]) == "create";
            var saved = backups.Where(b => string.Equals(b.Path, path, StringComparison.OrdinalIgnoreCase) && b.Time <= edits[0].Time).OrderBy(b => b.Time).LastOrDefault();
            var original = saved?.File == null ? null : Bytes(saved.File);
            var current = Bytes(path);
            var now = current == null ? null : Decode(current);
            var known = created ? saved != null && saved.File == null : original != null && Clean(Decode(original)) == before;
            var note = before == null || File.Exists(path) && now == null ? "too large"
                : now == null ? created ? "undone" : "deleted since"
                : Clean(now) == before && !created ? "undone"
                : mixed || left == null ? "also changed by something else"
                : Clean(now) != left ? "changed since"
                : !known ? "no backup" : SharedContext.Inside(folder, path) ? "" : "outside this folder";
            var shown = original == null || !known ? Like(now, before ?? "") : Decode(original);
            return new TurnChange(new FileChange(path, shown, now != null && Clean(now) == left || left == null ? null : Like(now, left), added, removed), created, note, original, current);
        }

        private static string? Left(string? original, JsonObject result)
        {
            if (Text(result["content"]) is { } content) return Clean(content);
            return original == null ? null : Replace(Clean(original), new JsonObject { ["old_string"] = Text(result["oldString"]), ["new_string"] = Text(result["newString"]), ["replace_all"] = result["replaceAll"]?.DeepClone() });
        }

        private static IEnumerable<(string Path, string? Original, JsonObject Result, DateTimeOffset Time)> Edits(IEnumerable<string> records)
        {
            var edits = records.Where(r => r.Contains("\"originalFile\"")).Select(r => JsonNode.Parse(r)).OfType<JsonObject>().OrderBy(r => Text(r["timestamp"]) ?? "", StringComparer.Ordinal);
            foreach (var line in edits)
            {
                if (!(line["toolUseResult"] is JsonObject result)) continue;
                var path = ProjectFiles.OnDrive(Text(result["filePath"]));
                if (path == null || PlanFile.IsMatch(path)) continue;
                yield return (path, Text(result["originalFile"]) ?? (Text(result["type"]) == "create" ? "" : null), result, DateTimeOffset.TryParse(Text(line["timestamp"]), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var time) ? time : default);
            }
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

        private static string? Read(string path)
        {
            return Bytes(path) is { } bytes ? Decode(bytes) : null;
        }

        private static byte[]? Bytes(string path)
        {
            if (!File.Exists(path) || new FileInfo(path).Length > MaxSize) return null;
            using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var copy = new MemoryStream())
            {
                stream.CopyTo(copy);
                return copy.ToArray();
            }
        }

        private static string Decode(byte[] bytes)
        {
            using (var reader = new StreamReader(new MemoryStream(bytes), Encoding.UTF8))
                return reader.ReadToEnd();
        }

        private static string Clean(string text) => Lines(text).TrimStart('\uFEFF');

        private static string Lines(string text) => text.Replace("\r\n", "\n");

        private static string Like(string? current, string text) => current != null && current.Contains("\r\n") ? text.Replace("\n", "\r\n") : text;

        private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    }
}
