using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public sealed class UnsavedWork
{
    public UnsavedWork(int files, int commits, string branch)
    {
        Files = files;
        Commits = commits;
        Branch = branch;
    }

    public int Files { get; }
    public int Commits { get; }
    public string Branch { get; }
}

public static class Worktrees
{
    private const string Place = "\\.claude\\worktrees\\";
    private static readonly TimeSpan Longest = TimeSpan.FromMinutes(3);
    private static readonly Regex Named = new Regex(@"^[A-Za-z0-9](?:[A-Za-z0-9_-]|\.(?!\.|lock\z)){0,49}(?<!\.)\z");
    private static readonly Regex Owner = new Regex(@"^claude session .*\(pid (\d+)\)");

    public static bool IsName(string name) => Named.IsMatch(name);

    public static string Folder(string repository, string name) => repository.TrimEnd('\\') + Place + name;

    public static string? NameOf(string? folder) => Split(folder)?.Name;

    public static string Repository(string folder)
    {
        if (Split(folder) is { } tree) return tree.Repository;
        for (var at = new DirectoryInfo(folder); at != null; at = at.Parent)
            if (Directory.Exists(Path.Combine(at.FullName, ".git")) || File.Exists(Path.Combine(at.FullName, ".git"))) return at.FullName.TrimEnd('\\');
        return folder;
    }

    public static IReadOnlyList<string> Of(string repository)
    {
        var place = repository.TrimEnd('\\') + Place;
        return Directory.Exists(place)
            ? Directory.GetDirectories(place).Where(tree => File.Exists(Path.Combine(tree, ".git"))).ToArray()
            : Array.Empty<string>();
    }

    public static string SolutionIn(string tree, string? solution)
    {
        var repository = Repository(tree) + "\\";
        if (solution == null || !solution.StartsWith(repository, StringComparison.OrdinalIgnoreCase)) return tree;
        var copy = Path.Combine(tree, solution.Substring(repository.Length));
        return File.Exists(copy) ? copy : tree;
    }

    public static string Make(string executable, string from, string name, Func<string, bool> trusted)
    {
        if (!IsName(name)) throw new ArgumentException("Use letters, digits, - and _ for the name.");
        var repository = Repository(from);
        if (!trusted(repository))
            throw new InvalidOperationException($"The copy has all of {repository}, but you trusted only a part of it. Open that folder and trust it first.");
        var tree = Folder(repository, name);
        if (Directory.Exists(tree)) return tree;
        var made = new TaskCompletionSource<string?>();
        var arguments = $"-p --worktree {name} --input-format stream-json --output-format stream-json --verbose --strict-mcp-config --no-session-persistence";
        using (var making = new ClaudeProcess(executable, arguments, repository, line =>
        {
            if (line.Contains("\"control_response\"")) made.TrySetResult(null);
        }, (code, error) => made.TrySetResult(error.Length > 0 ? error : $"The claude command ended with code {code}.")))
        {
            making.Send(ClaudeProtocol.Initialize("worktree", false, false));
            if (!made.Task.Wait(Longest)) throw new IOException("Making the worktree took too long.");
        }
        if (made.Task.Result is { } problem) throw new IOException(problem);
        return Directory.Exists(tree) ? tree : throw new IOException($"Claude made the worktree in another folder than {tree}, so the chat cannot open it.");
    }

    public static UnsavedWork Unsaved(string tree, string? git)
    {
        var status = GitChanges.Read(git, "status --porcelain=v1 -z --untracked-files=all --no-renames", tree);
        var files = status.Count(sign => sign == '\0');
        var branch = GitChanges.Read(git, "branch --show-current", tree).Trim();
        var others = branch.Length > 0 ? $"--exclude=\"{branch}\" --branches" : "--branches";
        var commits = GitChanges.Read(git, $"rev-list --count HEAD --not {others} --remotes --tags", tree).Trim();
        return new UnsavedWork(files, int.Parse(commits, CultureInfo.InvariantCulture), branch);
    }

    public static UnsavedWork Check(string tree, int files, string? git)
    {
        if (NameOf(tree) == null) throw new InvalidOperationException("This folder is not a worktree of Claude Code.");
        var work = Unsaved(tree, git);
        if (work.Files != files) throw new InvalidOperationException("The files in this worktree changed just now. Nothing was removed.");
        if (work.Branch.Length == 0 && work.Commits > 0)
            throw new InvalidOperationException("This worktree has commits that are on no branch. Make a branch for them first.");
        if (Lock(tree, git) is { } reason && !IsLeftOver(reason))
            throw new InvalidOperationException(reason.Length > 0 ? $"This worktree is locked: {reason}" : "This worktree is locked.");
        return work;
    }

    public static UnsavedWork Remove(string tree, int files, string? git)
    {
        var work = Check(tree, files, git);
        CheckUnused(tree);
        var repository = Repository(tree);
        if (Lock(tree, git) != null) GitChanges.Read(git, $"worktree unlock \"{tree}\"", repository);
        GitChanges.Read(git, $"worktree remove {(work.Files > 0 ? "--force " : "")}\"{tree}\"", repository);
        if (work.Commits == 0 && work.Branch == "worktree-" + NameOf(tree)) GitChanges.Read(git, $"branch -D \"{work.Branch}\"", repository);
        return work;
    }

    private static void CheckUnused(string tree)
    {
        var aside = $"{tree}.{Guid.NewGuid():N}";
        try
        {
            Directory.Move(tree, aside);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            throw new InvalidOperationException("Another program still uses this worktree, such as Visual Studio or a terminal. Close it there first.", error);
        }
        Directory.Move(aside, tree);
    }

    private static string? Lock(string tree, string? git)
    {
        var file = Path.Combine(tree, GitChanges.Read(git, "rev-parse --git-path locked", tree).Trim());
        return File.Exists(file) ? File.ReadAllText(file).Trim() : null;
    }

    private static bool IsLeftOver(string reason)
    {
        if (!(Owner.Match(reason) is { Success: true } owner) || !int.TryParse(owner.Groups[1].Value, out var id)) return false;
        try
        {
            using (var process = Process.GetProcessById(id)) return process.ProcessName is not ("claude" or "node");
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException or Win32Exception)
        {
            return true;
        }
    }

    private static (string Repository, string Name)? Split(string? folder)
    {
        var at = folder?.LastIndexOf(Place, StringComparison.OrdinalIgnoreCase) ?? -1;
        if (at <= 0) return null;
        var name = folder!.Substring(at + Place.Length).Split('\\')[0];
        return name.Length > 0 ? (folder.Substring(0, at), name) : null;
    }
}
