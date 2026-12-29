using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;

namespace ClaudeCode.Core;

public sealed class OtherChange
{
    private readonly List<ChangePart> parts = new List<ChangePart>();

    internal OtherChange(string path, bool bySubagent)
    {
        Path = path;
        BySubagent = bySubagent;
    }

    public string Path { get; }
    public bool BySubagent { get; }
    public bool Created { get; internal set; }
    public bool Deleted { get; internal set; }
    public int Added { get; private set; }
    public int Removed { get; private set; }
    public IReadOnlyList<ChangePart> Parts => parts;

    internal void Add(int oldStart, int newStart, List<string> lines)
    {
        Added += lines.Count(line => line[0] == '+');
        Removed += lines.Count(line => line[0] == '-');
        parts.Add(ChangeParts.Read(oldStart, newStart, lines));
    }
}

public static class OtherChanges
{
    private static readonly string[] EditTools = { "Edit", "MultiEdit", "Write", "NotebookEdit" };

    public static IReadOnlyList<OtherChange> InTurn(IEnumerable<string> records, IEnumerable<string> ofSubagents)
    {
        var found = new Dictionary<(string, bool), OtherChange>();
        OtherChange? At(string? raw, bool bySubagent)
        {
            var path = ProjectFiles.OnDrive(raw);
            if (path == null || FileChanges.IsPlan(path)) return null;
            var key = (path.ToUpperInvariant(), bySubagent);
            if (!found.TryGetValue(key, out var change)) found[key] = change = new OtherChange(path, bySubagent);
            return change;
        }
        foreach (var line in records.Where(r => r.Contains("\"bashEditDiff\"")))
            if (JsonNode.Parse(line)?["toolUseResult"] is JsonObject result && result["bashEditDiff"] is JsonObject diff) Add(diff, path => At(path, false));
        foreach (var path in Edited(ofSubagents)) At(path, true);
        return found.Values.Where(change => !(change.Created && change.Deleted)).ToList();
    }

    private static void Add(JsonObject diff, Func<string?, OtherChange?> at)
    {
        var created = Texts(diff["createdFiles"]);
        var deleted = Texts(diff["deletedFiles"]);
        foreach (var path in Texts(diff["changedFiles"]))
        {
            var known = at(path);
            if (known == null) continue;
            known.Created |= created.Contains(path) && !known.Deleted;
            known.Deleted = deleted.Contains(path);
        }
        foreach (var file in (diff["files"] as JsonArray ?? new JsonArray()).OfType<JsonObject>())
            foreach (var hunk in (file["hunks"] as JsonArray ?? new JsonArray()).OfType<JsonObject>())
            {
                var lines = Texts(hunk["lines"]).Where(line => line.Length > 0).ToList();
                at(Text(file["filePath"]))?.Add(Number(hunk["oldStart"]), Number(hunk["newStart"]), lines);
            }
    }

    private static List<string> Edited(IEnumerable<string> records)
    {
        var asked = new Dictionary<string, string>();
        var done = new List<string>();
        foreach (var line in records.Where(r => r.Contains("\"tool_use\"") || r.Contains("\"tool_result\"")))
        {
            if (!(JsonNode.Parse(line)?["message"]?["content"] is JsonArray content)) continue;
            foreach (var part in content.OfType<JsonObject>())
            {
                if (Text(part["type"]) == "tool_use" && EditTools.Contains(Text(part["name"])) && Text(part["id"]) is { } id
                    && (Text(part["input"]?["file_path"]) ?? Text(part["input"]?["notebook_path"])) is { } path)
                    asked[id] = path;
                else if (Text(part["type"]) == "tool_result" && Text(part["tool_use_id"]) is { } answered && asked.TryGetValue(answered, out var file)
                    && !(part["is_error"] is JsonValue error && error.TryGetValue<bool>(out var failed) && failed))
                    done.Add(file);
            }
        }
        return done;
    }

    private static List<string> Texts(JsonNode? node) => (node as JsonArray ?? new JsonArray()).Select(Text).OfType<string>().ToList();

    private static int Number(JsonNode? node) => node is JsonValue value && value.TryGetValue<int>(out var number) ? number : 0;

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}
