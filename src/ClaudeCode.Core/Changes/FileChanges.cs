using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core;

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
    public bool IsPlan { get; private set; }
    public bool Editable => After != null && Before.IndexOf('\uFFFD') < 0;

    public static FileChange Plan(string text) => new FileChange("Plan.md", text, text) { IsPlan = true };
}

public static class FileChanges
{
    private const long MaxSize = 4 * 1024 * 1024;
    private static readonly Regex PlanFile = new Regex(@"\\\.claude[^\\]*\\plans\\[^\\]+\.md$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    public static FileChange? Proposed(string tool, JsonObject input)
    {
        if (tool == "ExitPlanMode") return Text(input["plan"]) is { } plan ? FileChange.Plan(plan) : null;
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
        if (shown.IsPlan) return ChangedPlan(input, Lines(text));
        var name = System.IO.Path.GetFileName(shown.Path);
        string before = Lines(shown.Before), after = Lines(text);
        var exists = File.Exists(shown.Path);
        var current = Read(shown.Path);
        if (exists && current == null || Lines(current ?? "") != before)
            throw new InvalidOperationException($"{name} changed after this proposal opened, so nothing was written. "
                + "Answer No, or close the diff to use Claude's edit.");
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
        if (tool != "Edit" || ReplacesAll(input) || Text(input["old_string"]) == null || Text(input["new_string"]) == null) return null;
        var picked = (JsonObject)input.DeepClone();
        picked["new_string"] = text;
        return picked;
    }

    internal static bool IsPlan(string path) => PlanFile.IsMatch(path);

    public static bool Same(string one, string other) => Lines(one) == Lines(other);

    private static JsonObject ChangedPlan(JsonObject input, string text)
    {
        if (string.IsNullOrWhiteSpace(text)) throw new InvalidOperationException("The plan is empty. Answer No instead.");
        var changed = (JsonObject)input.DeepClone();
        changed["plan"] = text;
        return changed;
    }

    public static IReadOnlyList<FileChange> InSession(IEnumerable<string> records)
    {
        var found = new Dictionary<string, (string Before, int Added, int Removed)>(StringComparer.OrdinalIgnoreCase);
        var order = new List<string>();
        foreach (var edit in Edits(records))
        {
            if (!found.TryGetValue(edit.Path, out var change))
            {
                if (edit.Original == null) continue;
                order.Add(edit.Path);
                change = (edit.Original, 0, 0);
            }
            var (added, removed) = Count(edit.Result);
            found[edit.Path] = (change.Before, change.Added + added, change.Removed + removed);
        }
        var changes = new List<FileChange>();
        foreach (var path in order)
        {
            var (before, added, removed) = found[path];
            var exists = File.Exists(path);
            var current = Read(path);
            if (exists && current == null) continue;
            if (Lines(current ?? "") == Lines(before)) continue;
            changes.Add(new FileChange(path, Like(current, Lines(before)), exists ? null : "", added, removed));
        }
        return changes;
    }

    public static IReadOnlyList<TurnChange> InTurn(string folder, IEnumerable<string> records, IReadOnlyList<Backup> backups) =>
        Edits(records)
            .GroupBy(e => e.Path, StringComparer.OrdinalIgnoreCase)
            .Select(g => InTurn(folder, g.Key, g.ToList(), backups))
            .OfType<TurnChange>()
            .ToList();

    private static TurnChange? InTurn(string folder, string path, List<Edit> edits, IReadOnlyList<Backup> backups)
    {
        var replay = new Replay(edits);
        if (replay.ChangedNothing) return null;
        var saved = backups
            .Where(b => string.Equals(b.Path, path, StringComparison.OrdinalIgnoreCase) && b.Time <= edits[0].Time)
            .OrderBy(b => b.Time)
            .LastOrDefault();
        var original = saved?.File == null ? null : Bytes(saved.File);
        var current = Bytes(path);
        var now = current == null ? null : Decode(current);
        var known = replay.Created ? saved != null && saved.File == null : original != null && Clean(Decode(original)) == replay.Before;
        var before = original == null || !known ? Like(now, replay.Before ?? "") : Decode(original);
        var parts = Parts(replay, now);
        var after = replay.Left == null || parts != null ? null : Like(now, replay.Left);
        var note = Note(folder, path, replay, now, known, parts != null);
        var change = new FileChange(path, before, after, replay.Added, replay.Removed);
        return new TurnChange(change, replay.Created, note, original, current, parts ?? Shown(replay, now));
    }

    private static IReadOnlyList<ChangePart>? Parts(Replay replay, string? now)
    {
        if (now == null || replay.Before == null || replay.Left == null || replay.Mixed) return null;
        if (replay.Created) return Clean(now) == replay.Left ? ChangeParts.Created(replay.Left) : null;
        return ChangeParts.Find(replay.Before, replay.Left, Clean(now));
    }

    private static IReadOnlyList<ChangePart> Shown(Replay replay, string? now)
    {
        if (now == null || replay.Before == null || replay.Left == null || replay.Mixed) return Array.Empty<ChangePart>();
        return replay.Created ? ChangeParts.Created(replay.Left) : ChangeParts.List(replay.Before, replay.Left);
    }

    private static string Note(string folder, string path, Replay replay, string? now, bool known, bool asLeft)
    {
        if (replay.Before == null || now == null && File.Exists(path)) return "too large";
        if (now == null) return replay.Created ? "undone" : "deleted since";
        if (Clean(now) == replay.Before && !replay.Created) return "undone";
        if (replay.Mixed || replay.Left == null) return "also changed by something else";
        if (!asLeft) return "changed since";
        if (!known) return "no backup";
        return SharedContext.Inside(folder, path) ? "" : "outside this folder";
    }

    private static string? After(string? original, JsonObject result)
    {
        if (Text(result["content"]) is { } content) return Clean(content);
        if (original == null) return null;
        var edit = new JsonObject
        {
            ["old_string"] = Text(result["oldString"]),
            ["new_string"] = Text(result["newString"]),
            ["replace_all"] = result["replaceAll"]?.DeepClone(),
        };
        return Replace(Clean(original), edit);
    }

    private static IEnumerable<Edit> Edits(IEnumerable<string> records)
    {
        var lines = records
            .Where(r => r.Contains("\"originalFile\""))
            .Select(r => JsonNode.Parse(r))
            .OfType<JsonObject>()
            .OrderBy(r => Text(r["timestamp"]) ?? "", StringComparer.Ordinal);
        foreach (var line in lines)
        {
            if (!(line["toolUseResult"] is JsonObject result)) continue;
            var path = ProjectFiles.OnDrive(Text(result["filePath"]));
            if (path == null || IsPlan(path)) continue;
            DateTimeOffset.TryParse(Text(line["timestamp"]), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var time);
            yield return new Edit(path, result, time);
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
        return ReplacesAll(edit) ? text.Replace(old, fresh) : text.Substring(0, at) + fresh + text.Substring(at + old.Length);
    }

    private static bool ReplacesAll(JsonObject edit) => edit["replace_all"] is JsonValue all && all.TryGetValue<bool>(out var every) && every;

    private static (int Added, int Removed) Count(JsonObject result)
    {
        if (result["structuredPatch"] is JsonArray patch && patch.Count > 0)
        {
            var lines = patch.OfType<JsonObject>().SelectMany(h => h["lines"] as JsonArray ?? new JsonArray()).Select(l => Text(l) ?? "").ToList();
            int Starting(string sign) => lines.Count(l => l.StartsWith(sign, StringComparison.Ordinal));
            return (Starting("+"), Starting("-"));
        }
        var content = Text(result["type"]) == "create" ? Lines(Text(result["content"]) ?? "").TrimEnd('\n') : "";
        return (content.Length == 0 ? 0 : content.Split('\n').Length, 0);
    }

    private static string? Read(string path) => Bytes(path) is { } bytes ? Decode(bytes) : null;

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

    private sealed class Edit
    {
        public Edit(string path, JsonObject result, DateTimeOffset time)
        {
            Path = path;
            Result = result;
            Time = time;
        }

        public string Path { get; }
        public JsonObject Result { get; }
        public DateTimeOffset Time { get; }
        public bool Creates => Text(Result["type"]) == "create";
        public string? Original => Text(Result["originalFile"]) ?? (Creates ? "" : null);
    }

    private sealed class Replay
    {
        public Replay(List<Edit> edits)
        {
            Created = edits[0].Creates;
            Before = edits[0].Original is { } first ? Clean(first) : null;
            Left = Before;
            foreach (var edit in edits)
            {
                Mixed |= edit.Original is not { } original || Left != Clean(original);
                Left = After(edit.Original, edit.Result);
                var (added, removed) = Count(edit.Result);
                Added += added;
                Removed += removed;
            }
        }

        public bool Created { get; }
        public string? Before { get; }
        public string? Left { get; }
        public bool Mixed { get; }
        public int Added { get; }
        public int Removed { get; }
        public bool ChangedNothing => Before != null && Before == Left && !Mixed;
    }
}
