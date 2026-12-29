using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.VisualBasic.FileIO;
using Microsoft.VisualStudio.Shell;
using ClaudeCode.Core;
using static ClaudeCode.Core.JsonFields;
using Task = System.Threading.Tasks.Task;

namespace ClaudeCode.VisualStudio;

internal sealed class EditReview : IDisposable
{
    private readonly ChatController chat;
    private readonly Action<JsonObject> send;
    private readonly Action<string> fail;
    private readonly DiffWindows diffs = new DiffWindows();
    private string preview = "";
    private int picks;
    private bool disposed;

    public EditReview(ChatController chat, Action<JsonObject> send, Action<string> fail)
    {
        this.chat = chat;
        this.send = send;
        this.fail = fail;
        diffs.Edited = (key, state) =>
        {
            if (key == "edit:" + preview) send(new JsonObject { ["kind"] = "edited", ["id"] = preview, ["state"] = state });
        };
    }

    public void Dispose()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        disposed = true;
        diffs.Dispose();
    }

    public void Preview(string id)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (preview == id && diffs.Activate("edit:" + preview)) return;
        Close();
        preview = id;
        Show("edit:" + id, id, null);
    }

    public void Close()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        preview = "";
        diffs.ClosePreviews();
    }

    public void ShowChange(string session, string path)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        Show("change:" + path, session, path);
    }

    public string? TakeTyped(string id)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (preview != id || !(diffs.Typed("edit:" + id) is { } typed))
            return null;
        if (!typed.Shown.IsPlan && OpenDocuments.IsUnsaved(typed.Shown.Path))
            return $"{Path.GetFileName(typed.Shown.Path)} has unsaved changes in the editor, so nothing was written. "
                + "Answer No, or close the diff to use Claude's edit.";
        try
        {
            chat.Change(id, typed.Shown, typed.Text);
            return null;
        }
        catch (Exception error) when (error is InvalidOperationException or IOException or UnauthorizedAccessException)
        {
            return error.Message;
        }
    }

    public void FollowPicks(string id)
    {
        var turn = ++picks;
        ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
        {
            try
            {
                var change = await Task.Run(() => chat.Proposed(id));
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                if (!disposed && change != null && preview == id && turn == picks) diffs.Follow("edit:" + id, change);
            }
            catch (Exception error) when (error is IOException or UnauthorizedAccessException or COMException or ArgumentException)
            {
                fail($"Could not update the changes. {error.Message}");
            }
        }).FileAndForget("claudeCode/pick");
    }

    public void ReviewTurn(JsonElement command, bool undo)
    {
        string id = Text(command, "id") ?? "", prompt = Text(command, "prompt") ?? "", path = Text(command, "path") ?? "", key = "turn:" + prompt + path;
        var next = Text(command, "next");
        int? part = command.TryGetProperty("part", out _) ? Number(command, "part") : null;
        ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
        {
            TurnChange? found = null;
            string? problem = null;
            try
            {
                found = await Task.Run(() => chat.TurnChanges(id, prompt, next).FirstOrDefault(c => c.Change.Path == path));
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                if (disposed) return;
                var name = Path.GetFileName(path);
                if (found == null) problem = $"Nothing is left of the change to {name}.";
                else if (!undo) diffs.Show(key, found.Change, false, true);
                else if (OpenDocuments.IsUnsaved(path)) problem = $"{name} was not undone: it has unsaved changes in the editor.";
                else
                {
                    diffs.Close(key);
                    if (part is { } one) found.Undo(one, Recycle);
                    else found.Undo(Recycle);
                }
                if (undo && problem != null && found != null) diffs.Show(key, found.Change, false, true);
            }
            catch (Exception error) when (error is InvalidOperationException or OperationCanceledException || IsExpected(error))
            {
                problem = error.Message;
            }
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
            if (disposed) return;
            if (undo) send(new JsonObject { ["kind"] = "undone", ["id"] = id, ["prompt"] = prompt, ["problem"] = problem });
            else if (problem != null) fail($"Could not show the changes. {problem}");
        }).FileAndForget("claudeCode/turn");
    }

    private static void Recycle(string file) => FileSystem.DeleteFile(file, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin);

    private static bool IsExpected(Exception error) =>
        error is IOException or UnauthorizedAccessException or COMException or JsonException or ArgumentException;

    private void Show(string key, string id, string? path) =>
        ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
        {
            var picked = picks;
            try
            {
                var change = await Task.Run(() => path == null ? chat.Proposed(id) : chat.Changes(id).FirstOrDefault(c => c.Path == path));
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                if (disposed || change == null || (path == null && preview != id)) return;
                if (change.IsPlan) diffs.ShowPlan(key, change);
                else diffs.Show(key, change, path == null);
                if (path == null && picked != picks) FollowPicks(id);
            }
            catch (Exception error) when (IsExpected(error))
            {
                fail($"Could not open the changes. {error.Message}");
            }
        }).FileAndForget("claudeCode/diff");
}
