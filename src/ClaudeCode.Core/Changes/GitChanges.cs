using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace ClaudeCode.Core;

public sealed class GitItem
{
    public GitItem(string kind, string name, string detail, string text)
    {
        Kind = kind;
        Name = name;
        Detail = detail;
        Text = text;
    }

    public string Kind { get; }
    public string Name { get; }
    public string Detail { get; }
    public string Text { get; }
}

public sealed class GitChanges
{
    private const int MostFiles = 200;
    private const int MostCommits = 10;
    private const int Limit = 15000;
    private const string Safe = "--no-optional-locks -c core.fsmonitor=false -c core.quotepath=false ";
    private static readonly string[] Bases =
    {
        "refs/remotes/origin/HEAD",
        "refs/remotes/origin/main",
        "refs/remotes/origin/master",
        "refs/heads/main",
        "refs/heads/master",
    };
    private readonly string git;
    private readonly string branch;
    private readonly string place;

    private GitChanges(string git, string root)
    {
        this.git = git;
        Root = root;
        branch = Try("branch --show-current")?.Trim() ?? "";
        place = $"Git repository: {Root}\n{(branch.Length > 0 ? $"Branch: {branch}" : "No branch is checked out.")}\nPaths are relative to the repository.\n";
    }

    public string Root { get; }

    public static GitChanges Open(string folder, string? git)
    {
        try
        {
            var root = Read(git, "rev-parse --show-toplevel", folder).TrimEnd('\r', '\n');
            return new GitChanges(git!, Path.GetFullPath(root));
        }
        catch (IOException error) when (error.Message.IndexOf("not a git repository", StringComparison.OrdinalIgnoreCase) >= 0)
        {
            throw new IOException($"{folder} is not in a Git repository.", error);
        }
    }

    internal static string Read(string? git, string arguments, string folder) =>
        git == null
            ? throw new IOException("git was not found. Install Git and make sure it is in the PATH.")
            : ClaudeCommand.Run(git, Safe + arguments, folder, Limit);

    public bool Contains(string path) => path.StartsWith(Root.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);

    public IReadOnlyList<GitItem> Items() => new[] { Uncommitted(), OfBranch() }.OfType<GitItem>().Concat(Commits()).ToArray();

    public GitItem? Uncommitted()
    {
        var groups = new[] { "In conflict", "Staged", "Not staged", "New, not in Git yet" }.ToDictionary(name => name, _ => new List<string>());
        var files = 0;
        var fields = new Queue<string>(Fields(Run("status --porcelain=v1 -z")));
        while (fields.Count > 0)
        {
            var entry = fields.Dequeue();
            char staged = entry[0], changed = entry[1];
            var name = entry.Substring(3);
            if (staged is 'R' or 'C' || changed is 'R' or 'C') name = $"{fields.Dequeue()} -> {name}";
            files++;
            if (staged == '?') groups["New, not in Git yet"].Add(name);
            else if (staged == 'U' || changed == 'U' || staged == changed && staged is 'A' or 'D') groups["In conflict"].Add(name);
            else
            {
                if (staged != ' ') groups["Staged"].Add($"{staged} {name}");
                if (changed != ' ') groups["Not staged"].Add($"{changed} {name}");
            }
        }
        if (files == 0) return null;
        var text = place + string.Concat(groups.Where(group => group.Value.Count > 0).Select(group => $"\n{group.Key}:\n{Listed(group.Value)}"));
        var how = "\n`git diff --cached` shows the staged changes, `git diff` the others. Read new files directly.";
        var kind = groups["Staged"].Count > 0 ? "staged" : "uncommitted";
        return new GitItem(kind, $"Uncommitted changes, {Counted($"{files}", "file")}", Path.GetFileName(Root), text + how);
    }

    private GitItem? OfBranch()
    {
        var known = Try($"for-each-ref --format=%(refname) {string.Join(" ", Bases)}") ?? "";
        foreach (var name in Bases.Intersect(known.Split('\n').Select(line => line.Trim())))
        {
            if (!(Try($"merge-base {name} HEAD")?.Trim() is { Length: > 0 } start)) continue;
            var commits = Try($"rev-list --count {start}..HEAD")?.Trim();
            if (commits is null or "0") continue;
            var files = Files(Run($"diff --no-ext-diff --name-status -z {start} HEAD")).ToList();
            var from = name.Substring(name.IndexOf('/', 5) + 1).Replace("origin/HEAD", "origin");
            var title = branch.Length > 0 ? $"Changes of {branch}" : "Changes of this branch";
            var text = $"{place}\nCommitted since {from}, {Counted(commits, "commit")}:\n{Listed(files)}";
            var how = $"\n`git diff {start} HEAD` shows the changes, `git log {start}..HEAD` the commits.";
            return new GitItem("branch", $"{title}, {Counted($"{files.Count}", "file")}", $"Since {from}", text + how);
        }
        return null;
    }

    private IEnumerable<GitItem> Commits() =>
        from line in (Try($"log -{MostCommits} --format=%H%x09%s") ?? "").Split('\n')
        let at = line.IndexOf('\t')
        where at > 0
        let id = line.Substring(0, at)
        let subject = Plain(line.Substring(at + 1).Trim())
        select new GitItem("commit", $"Commit {id.Substring(0, 7)}", subject, $"{place}\nCommit: {id}\nSubject: {subject}\n\n`git show {id}` shows it.");

    private static IEnumerable<string> Files(string output)
    {
        var fields = new Queue<string>(Fields(output));
        while (fields.Count > 1)
        {
            var kind = fields.Dequeue()[0];
            var name = fields.Dequeue();
            yield return kind is 'R' or 'C' ? $"{kind} {name} -> {fields.Dequeue()}" : $"{kind} {name}";
        }
    }

    private static string[] Fields(string output) => output.Split(new[] { '\0' }, StringSplitOptions.RemoveEmptyEntries);

    private static string Listed(List<string> files)
    {
        var more = files.Count > MostFiles ? $"and {files.Count - MostFiles} more\n" : "";
        return string.Concat(files.Take(MostFiles).Select(file => Plain(file) + "\n")) + more;
    }

    private static string Plain(string text) => new string(text.Select(c => char.IsControl(c) ? ' ' : c).ToArray());

    private static string Counted(string count, string what) => $"{count} {what}{(count == "1" ? "" : "s")}";

    private string Run(string arguments) => Read(git, arguments, Root);

    private string? Try(string arguments)
    {
        try
        {
            return Run(arguments);
        }
        catch (IOException)
        {
            return null;
        }
    }
}
