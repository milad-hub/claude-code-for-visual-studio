using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core;

public static class SaveHook
{
    public const string Id = "save";
    public const string Matcher = "Read|Edit|MultiEdit|Write|NotebookEdit|Bash|PowerShell";
    private const string Untitled = "~vs";
    private static readonly Regex Reads = new Regex(@"^\s*(?:cat|head|tail|type|Get-Content|sed)\s", RegexOptions.IgnoreCase);
    private static readonly Regex Words = new Regex(@"""([^""]*)""|'([^']*)'|([^\s""'|;&<>()]+)");
    private static readonly Regex UnixDrive = new Regex(@"^/([a-zA-Z])/");

    public static Func<string, bool>? Wanted(JsonObject input, bool allBeforeCommands)
    {
        var asked = input["tool_input"] as JsonObject;
        var folder = input["cwd"]?.ToString();
        switch (input["tool_name"]?.ToString())
        {
            case "Read":
            case "Edit":
            case "MultiEdit":
            case "Write":
                return These(folder, asked?["file_path"]?.ToString());
            case "NotebookEdit":
                return These(folder, asked?["notebook_path"]?.ToString());
            case "Bash":
            case "PowerShell":
                if (allBeforeCommands) return path => !IsUntitled(path);
                var command = asked?["command"]?.ToString() ?? "";
                return Reads.IsMatch(command) ? These(folder, Words.Matches(command).Cast<Match>().Select(Word).ToArray()) : null;
            default:
                return null;
        }
    }

    public static string? Changes(JsonObject input)
    {
        var asked = input["tool_input"] as JsonObject;
        var path = input["tool_name"]?.ToString() switch
        {
            "Edit" or "MultiEdit" or "Write" => asked?["file_path"]?.ToString(),
            "NotebookEdit" => asked?["notebook_path"]?.ToString(),
            _ => null,
        };
        return string.IsNullOrEmpty(path) ? null : ProjectFiles.Full(input["cwd"]?.ToString(), OnWindows(path!));
    }

    public static Func<string, bool>? These(string? folder, params string?[] paths)
    {
        var files = new HashSet<string>(
            paths.Where(p => !string.IsNullOrEmpty(p)).Select(p => ProjectFiles.Resolve(folder, OnWindows(p!))).OfType<string>(),
            StringComparer.OrdinalIgnoreCase
        );
        return files.Count == 0 ? (Func<string, bool>?)null : files.Contains;
    }

    public static bool IsUntitled(string path) => Path.GetFileName(path).StartsWith(Untitled, StringComparison.OrdinalIgnoreCase);

    private static string OnWindows(string path) => UnixDrive.Replace(path, "$1:/");

    private static string Word(Match match) => match.Groups.Cast<Group>().Skip(1).First(g => g.Success).Value;
}
