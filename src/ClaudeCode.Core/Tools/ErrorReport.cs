using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;

namespace ClaudeCode.Core;

public enum ErrorSeverity
{
    Error,
    Warning,
    Message,
}

public sealed class ErrorRow
{
    public ErrorSeverity Severity { get; set; }
    public string Code { get; set; } = "";
    public string Text { get; set; } = "";
    public string Project { get; set; } = "";
    public string File { get; set; } = "";
    public int Line { get; set; }
    public int Column { get; set; }
}

public static class ErrorReport
{
    public const string Properties = """
        {
          "file": {
            "type": "string",
            "description": "Only rows for this file: a name, a path from the project folder or a full path"
          },
          "severity": {
            "type": "string",
            "enum": ["error", "warning", "message"],
            "description": "Only rows of this kind. Without it: errors and warnings"
          }
        }
        """;
    private const int MaxRow = 2000;
    private const int MaxPicked = 50;
    private static readonly string[] Names = { "error", "warning", "message" };

    public static ToolResult Create(IReadOnlyCollection<ErrorRow> rows, JsonObject input, string? folder, bool open, bool building)
    {
        var file = Text(input, "file");
        var kind = Text(input, "severity");
        if (kind != null && !Names.Contains(kind)) throw new ArgumentException("severity must be error, warning or message.");
        if (!open && rows.Count == 0) return new ToolResult("No solution or folder is open in Visual Studio, so there are no errors to read.");
        var found = Merged(rows.Where(r => file == null || IsFile(r.File, file)));
        var counts = Names
            .Select((name, i) => (Count: found.Count(r => (int)r.Row.Severity == i), Name: name))
            .Select(c => $"{c.Count} {c.Name}{(c.Count == 1 ? "" : "s")}");
        var place = file == null ? "" : $" for {file}";
        var age = building
            ? "A build is running, so this can still change."
            : "Rows come from the last build and from open files, so they can be older than the last edit.";
        var head = $"Error List{place}: {string.Join(", ", counts)}.\n{age}";
        return new ToolResult(
            head,
            found
                .Where(r => kind == null ? r.Row.Severity != ErrorSeverity.Message : Names[(int)r.Row.Severity] == kind)
                .Select(r => Line(r.Row, r.Projects, folder))
                .ToList()
        );
    }

    public static IReadOnlyCollection<ErrorRow> Listed(IEnumerable<ErrorRow> rows, IReadOnlyCollection<ErrorRow> seen)
    {
        bool IsSeen(ErrorRow row) => seen.Any(s => s.Line == row.Line && s.File.Equals(row.File, StringComparison.OrdinalIgnoreCase));
        var listed = rows.Where(row => row.Severity != ErrorSeverity.Message && IsSeen(row)).ToList();
        return listed.Count > 0 ? listed : seen;
    }

    public static JsonObject Picked(IEnumerable<ErrorRow> rows, Func<string, bool> exists)
    {
        var found = Merged(rows);
        return new JsonObject
        {
            ["items"] = new JsonArray(found.Take(MaxPicked).Select(r => (JsonNode?)Item(r.Row, exists)).ToArray()),
            ["more"] = Math.Max(0, found.Count - MaxPicked),
        };
    }

    private static JsonObject Item(ErrorRow row, Func<string, bool> exists)
    {
        var item = new JsonObject { ["text"] = Short(Said(row)) };
        if (ProjectFiles.OnDrive(row.File) is not { } path) return item;
        if (!exists(path))
        {
            if (Path.HasExtension(path)) item["missing"] = Path.GetFileName(path);
        }
        else
        {
            var file = new JsonObject { ["name"] = Path.GetFileName(path), ["path"] = path };
            if (row.Line > 0)
            {
                file["from"] = row.Line;
                file["to"] = row.Line;
            }
            item["file"] = file;
        }
        return item;
    }

    private static List<(ErrorRow Row, string Projects)> Merged(IEnumerable<ErrorRow> rows) =>
        rows.GroupBy(r => (r.Severity, r.Code, r.Text, File: r.File.ToUpperInvariant(), r.Line, r.Column))
            .Select(g => (Row: g.First(), Projects: string.Join(", ", g.Select(r => r.Project).Where(p => p.Length > 0).Distinct())))
            .OrderBy(r => r.Row.Severity).ThenBy(r => r.Row.File, StringComparer.OrdinalIgnoreCase).ThenBy(r => r.Row.Line).ThenBy(r => r.Row.Column)
            .ToList();

    private static string Line(ErrorRow row, string projects, string? folder)
    {
        var place = row.File.Length == 0 ? "" : Shown(row.File, folder) + (row.Line > 0 ? $"({row.Line},{Math.Max(row.Column, 1)})" : "") + ": ";
        return Short(place + Said(row)) + (projects.Length > 0 ? $" [{projects}]" : "");
    }

    private static string Said(ErrorRow row)
    {
        var words = row.Text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        return $"{Names[(int)row.Severity]}{(row.Code.Length > 0 ? " " + row.Code : "")}: {string.Join(" ", words)}";
    }

    private static string Short(string text) => text.Length > MaxRow ? text.Substring(0, MaxRow) + "…" : text;

    public static string Shown(string file, string? folder) =>
        folder != null && file.StartsWith(folder.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)
            ? file.Substring(folder.TrimEnd('\\').Length + 1)
            : file;

    private static bool IsFile(string file, string wanted)
    {
        var name = wanted.Replace('/', '\\');
        if (name.StartsWith(".\\", StringComparison.Ordinal)) name = name.Substring(2);
        return file.Equals(name, StringComparison.OrdinalIgnoreCase) || file.EndsWith("\\" + name.TrimStart('\\'), StringComparison.OrdinalIgnoreCase);
    }

    private static string? Text(JsonObject input, string name) =>
        input[name] is JsonNode value
            ? value is JsonValue single && single.TryGetValue<string>(out var text)
                ? text.Length > 0
                    ? text
                    : null
                : throw new ArgumentException($"{name} must be text.")
            : null;
}
