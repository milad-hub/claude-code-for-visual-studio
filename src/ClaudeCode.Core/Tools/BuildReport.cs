using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;

namespace ClaudeCode.Core;

public sealed class BuildOutcome
{
    public bool Cancelled { get; set; }
    public bool Succeeded { get; set; }
    public int Built { get; set; }
    public int Failed { get; set; }
    public TimeSpan Time { get; set; }
}

public static class BuildReport
{
    public const string Properties = """
        {
          "project": {
            "type": "string",
            "description": "Only this project and what it needs: its name or path. Without it: the whole solution"
          },
          "rebuild": { "type": "boolean", "description": "Build everything again, also what did not change" }
        }
        """;

    public static ToolResult Create(BuildOutcome build, IReadOnlyCollection<ErrorRow> rows, string? folder)
    {
        var seconds = Math.Max(1, (int)Math.Round(build.Time.TotalSeconds));
        var head = $"The build {End(build)} after {seconds} s: {build.Built} of {build.Built + build.Failed} projects without errors.";
        var list = ErrorReport.Create(rows, new JsonObject { ["severity"] = "error" }, folder, true, false);
        if (!build.Cancelled && !build.Succeeded && list.Entries.Count == 0)
            head += " The Error List names no error; the reason is in the Output window of Visual Studio.";
        return new ToolResult(head + "\n" + list.Head, list.Entries);
    }

    private static string End(BuildOutcome build)
    {
        if (build.Cancelled) return "was cancelled in Visual Studio";
        return build.Succeeded ? "succeeded" : "failed";
    }

    public static int Find(string wanted, IReadOnlyList<string> projects)
    {
        var name = wanted.Replace('/', '\\');
        var found = Enumerable.Range(0, projects.Count).Where(i => Names(projects[i]).Contains(name, StringComparer.OrdinalIgnoreCase)).ToList();
        if (found.Count == 1)
            return found[0];
        var problem = found.Count == 0 ? "There is no project" : "There are several projects";
        var more = projects.Count > 50 ? $" and {projects.Count - 50} more" : "";
        throw new ArgumentException($"{problem} called {wanted}. Projects: {string.Join(", ", projects.Take(50))}{more}");
    }

    public static bool Belongs(string solution, string chat) =>
        Worktrees.NameOf(solution) == Worktrees.NameOf(chat) && (Inside(solution, chat) || Inside(chat, solution));

    private static IEnumerable<string> Names(string project) => new[] { project, Path.GetFileName(project), Path.GetFileNameWithoutExtension(project) };

    private static bool Inside(string folder, string parent) =>
        (folder.TrimEnd('\\') + "\\").StartsWith(parent.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);
}
