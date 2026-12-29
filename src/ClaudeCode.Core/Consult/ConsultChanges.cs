using System;
using System.IO;
using System.Linq;

namespace ClaudeCode.Core;

internal sealed class ConsultChanges
{
    private const int LongestDiff = 100_000;
    private const int MostNew = 200;
    private const string Diff = "diff --no-ext-diff --no-textconv --no-color -M HEAD -- . ";
    private static readonly string[] Private =
    {
        ".env", ".env.*", "*.pem", "*.key", "*.pfx", "*.p12", "*.snk", "id_rsa*", "id_ed25519*", "secrets.json", ".npmrc", ".netrc",
    };
    private static readonly string LeftOut = string.Join(" ", Private.Select(name => $"\":(exclude,icase,glob)**/{name}\""));
    private readonly string state;

    private ConsultChanges(string status, string diff)
    {
        state = status + diff;
        Files = Listed(status);
        Text = Told(Files, diff);
    }

    public string Files { get; }
    public string Text { get; }

    public static ConsultChanges? Take(string folder, string? git)
    {
        try
        {
            var status = GitChanges.Read(git, "status --porcelain=v1 --untracked-files=all -- . " + LeftOut, folder);
            var diff = GitChanges.Read(git, Diff + LeftOut, folder);
            return new ConsultChanges(status, diff);
        }
        catch (Exception error) when (BackgroundWork.IsExpected(error))
        {
            return null;
        }
    }

    public bool IsSame(ConsultChanges? later) => later?.state == state;

    private static string Listed(string status)
    {
        var lines = status.TrimEnd('\n').Split('\n');
        return string.Join("\n", lines.Take(MostNew)) + (lines.Length > MostNew ? $"\n{lines.Length - MostNew} more files" : "");
    }

    private static string Told(string list, string diff)
    {
        if (list.Length == 0) return "Git shows no uncommitted changes in the current folder.";
        var shown = diff.Length > LongestDiff
            ? $"{diff.Substring(0, LongestDiff)}\n{diff.Length - LongestDiff} more characters were left out. Read those files directly."
            : diff;
        return "The uncommitted changes in the current folder, from git status and git diff HEAD. New files (??) are only listed: read them directly. "
            + $"Files that often hold secrets, such as .env and keys, were left out.\n<changes>\n{list}\n\n{shown}\n</changes>";
    }
}
