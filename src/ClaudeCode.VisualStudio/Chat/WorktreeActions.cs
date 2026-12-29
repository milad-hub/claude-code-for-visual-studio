using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using ClaudeCode.Core;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using static ClaudeCode.Core.JsonFields;
using Task = System.Threading.Tasks.Task;

namespace ClaudeCode.VisualStudio;

internal sealed class WorktreeActions
{
    private static readonly TimeSpan Longest = TimeSpan.FromSeconds(10);
    private readonly ChatController chat;
    private readonly Launcher launcher;
    private readonly Func<string, bool> trusted;
    private readonly Action<JsonObject> send;
    private readonly Action<string> fail;
    private readonly Action<string?, string> move;

    public WorktreeActions(
        ChatController chat,
        Launcher launcher,
        Func<string, bool> trusted,
        Action<JsonObject> send,
        Action<string> fail,
        Action<string?, string> move
    )
    {
        this.chat = chat;
        this.launcher = launcher;
        this.trusted = trusted;
        this.send = send;
        this.fail = fail;
        this.move = move;
    }

    public void Handle(JsonElement command)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        switch (Text(command, "kind"))
        {
            case "newWorktree":
                Start(() => MakeAsync(Text(command, "name") ?? ""));
                break;
            case "openElsewhere":
                if (chat.PlaceOf(Text(command, "id") ?? "") is { } place) move(place, Text(command, "id")!);
                else fail("This session no longer exists. Refresh the list.");
                break;
            case "leaveWorktree":
                move(null, "");
                break;
            case "worktreeWork":
                Start(LookAsync);
                break;
            case "removeWorktree":
                Start(() => RemoveAsync(Number(command, "files")));
                break;
            case "openWorktreeSolution":
                OpenSolution();
                break;
        }
    }

    private void Start(Func<Task> work) => ThreadHelper.JoinableTaskFactory.RunAsync(work).FileAndForget("claudeCode/worktree");

    private async Task MakeAsync(string name)
    {
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
        var home = chat.Home;
        var from = chat.Folder;
        var (tree, problem) = await TryAsync(() =>
            ClaudeLocator.Find() is { } claude ? Worktrees.Make(claude, from!, name, trusted) : throw new IOException("The claude command was not found."));
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
        if (tree == null) send(new JsonObject { ["kind"] = "worktreeFailed", ["text"] = problem });
        else if (chat.Home == home) move(tree, "");
    }

    private async Task LookAsync()
    {
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
        var tree = chat.Folder!;
        var (work, problem) = await TryAsync(() => Worktrees.Unsaved(tree, ClaudeLocator.FindGit()));
        if (work == null) fail(problem);
        else send(new JsonObject { ["kind"] = "worktreeWork", ["files"] = work.Files, ["commits"] = work.Commits, ["branch"] = work.Branch });
    }

    private async Task RemoveAsync(int files)
    {
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
        var tree = chat.Folder!;
        if (ChatWindows.In(tree) > 1)
        {
            fail("Another chat works in this worktree. Close it first.");
            return;
        }
        var (_, problem) = await TryAsync(() => Worktrees.Check(tree, files, ClaudeLocator.FindGit()));
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
        if (problem.Length == 0)
        {
            var ended = await chat.Release(Longest);
            (_, problem) = ended
                ? await TryAsync(() => Worktrees.Remove(tree, files, ClaudeLocator.FindGit()))
                : (null, "Claude did not stop in time, so the worktree was not removed.");
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
            move(null, "");
        }
        if (problem.Length > 0) fail(problem);
    }

    private void OpenSolution()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var file = Package.GetGlobalService(typeof(SVsSolution)) is IVsSolution solution ? Builder.SolutionFile(solution) : null;
        var parts = Environment.GetCommandLineArgs();
        var suffix = parts.SkipWhile(part => !part.Equals("/rootsuffix", StringComparison.OrdinalIgnoreCase)).Skip(1).FirstOrDefault();
        var arguments = $"\"{Worktrees.SolutionIn(chat.Folder!, file)}\"" + (suffix == null ? "" : $" /rootsuffix \"{suffix}\"");
        using (var own = Process.GetCurrentProcess())
            launcher.Start(new ProcessStartInfo(own.MainModule.FileName, arguments) { UseShellExecute = false });
    }

    private static async Task<(T? Result, string Problem)> TryAsync<T>(Func<T> work) where T : class
    {
        try
        {
            return (await Task.Run(work), "");
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or InvalidOperationException or ArgumentException or Win32Exception)
        {
            return (null, error.Message);
        }
    }
}
