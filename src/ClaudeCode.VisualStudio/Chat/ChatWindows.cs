using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Events;
using Microsoft.VisualStudio.Shell.Interop;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal static class ChatWindows
{
    private const int Most = 20;
    private static readonly HashSet<int> asked = new HashSet<int>();
    private static readonly List<(string Folder, OpenChat Chat)> closed = new List<(string, OpenChat)>();
    private static readonly SessionStore sessions = new SessionStore();
    private static ClaudeCodePackage? package;
    private static OpenChats? open;
    private static string? restored;

    private static IReadOnlyList<ChatWindow> All
    {
        get
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return Enumerable.Range(0, Most).Select(id => Find(id)).OfType<ChatWindow>().ToArray();
        }
    }

    public static void Start(ClaudeCodePackage owner)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        package = owner;
        var data = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        open = new OpenChats(Path.Combine(data, "ClaudeCodeUnofficial", "open-chats", Path.GetFileName(owner.UserLocalDataPath.TrimEnd('\\'))));
        SolutionEvents.OnAfterOpenSolution += (_, _) => RestoreWhenIdle();
        SolutionEvents.OnAfterOpenFolder += (_, _) => RestoreWhenIdle();
        RestoreWhenIdle();
    }

    public static ChatWindow? Find(int id, bool create = false)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return package?.FindToolWindow(typeof(ChatWindow), id, create) as ChatWindow;
    }

    public static int LastUsed()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return All.OrderByDescending(chat => chat.LastUse).Select(chat => chat.Number).DefaultIfEmpty(Tabs().Keys.FirstOrDefault()).First();
    }

    public static int FreeNumber()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return Enumerable.Range(0, Most - 1).Except(Tabs().Keys).DefaultIfEmpty(Most - 1).First();
    }

    public static bool HasTab(int id)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return Tabs().ContainsKey(id);
    }

    public static void ShowStates()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var several = Tabs().Count > 1;
        var chats = All;
        var states = new JsonObject();
        foreach (var chat in chats)
        {
            chat.ShowState(several, chat.State);
            if (chat.Session.Length > 0 && chat.State.Length > 0) states[chat.Session] = chat.State;
        }
        var message = new JsonObject { ["kind"] = "chatStates", ["states"] = states };
        foreach (var chat in chats) chat.ShowChats(message);
    }

    public static void HideStates()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var several = Tabs().Count > 1;
        foreach (var chat in All) chat.ShowState(several, "");
        ShowStatesWhenIdle();
    }

    public static int In(string folder)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return All.Count(chat => string.Equals(chat.Folder, folder, StringComparison.OrdinalIgnoreCase));
    }

    public static void Asked(int id) => asked.Add(id);

    public static string? Session(string folder, int id) => open?.Session(folder, id) is { } session && sessions.Has(folder, session) ? session : null;

    public static void Keep(string folder, int id, string session, bool editor) => open?.Keep(folder, id, session, editor);

    public static void Closed(ChatWindow window)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        asked.Remove(window.Number);
        ShowStatesWhenIdle();
        if (VsShellUtilities.ShutdownToken.IsCancellationRequested || (window.Home ?? Solution.Folder()) is not { } folder) return;
        if (open?.In(folder).FirstOrDefault(chat => chat.Window == window.Number) is not { } last) return;
        closed.Add((folder, last));
        Keep(folder, window.Number, "", false);
    }

    public static (int Id, bool Editor)? TakeClosed()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var folder = Solution.Folder();
        if (folder == null) return null;
        closed.RemoveAll(one => IsOpen(one.Chat.Session) || !sessions.Has(one.Folder, one.Chat.Session));
        var index = closed.FindLastIndex(one => string.Equals(one.Folder, folder, StringComparison.OrdinalIgnoreCase));
        if (index < 0) return null;
        var chat = closed[index].Chat;
        var id = HasTab(chat.Window) ? FreeNumber() : chat.Window;
        if (HasTab(id)) return null;
        closed.RemoveAt(index);
        Keep(folder, id, chat.Session, chat.Editor);
        return (id, chat.Editor);
    }

    public static void Restore()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (Solution.Folder() is not { } folder || open == null || string.Equals(folder, restored, StringComparison.OrdinalIgnoreCase)) return;
        var first = restored == null;
        restored = folder;
        var windows = first ? open.Windows() : Tabs().Keys.Where(id => Find(id)?.Started != true).ToArray();
        foreach (var gone in open.In(folder).Where(chat => !sessions.Has(folder, chat.Session)).ToArray()) Keep(folder, gone.Window, "", false);
        var chats = open.In(folder).ToArray();
        CloseOthers(chats, windows);
        foreach (var chat in chats)
            if (!IsOpen(chat.Session)) Open(folder, chat);
    }

    private static void ShowStatesWhenIdle() => ThreadHelper.JoinableTaskFactory.StartOnIdle(ShowStates).FileAndForget("claudeCode/tabs");

    private static void RestoreWhenIdle() => ThreadHelper.JoinableTaskFactory.StartOnIdle(Restore).FileAndForget("claudeCode/restore");

    private static Dictionary<int, IVsWindowFrame> Tabs()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var tabs = new Dictionary<int, IVsWindowFrame>();
        const uint kinds = (uint)__WindowFrameTypeFlags.WINDOWFRAMETYPE_Tool | unchecked((uint)__WindowFrameTypeFlags.WINDOWFRAMETYPE_Uninitialized);
        if (!(Package.GetGlobalService(typeof(SVsUIShell)) is IVsUIShell4 shell) || ErrorHandler.Failed(shell.GetWindowEnum(kinds, out var all))) return tabs;
        var one = new IVsWindowFrame[1];
        while (all.Next(1, one, out var got) == VSConstants.S_OK && got == 1)
            if (
                ErrorHandler.Succeeded(one[0].GetGuidProperty((int)__VSFPROPID.VSFPROPID_GuidPersistenceSlot, out var kind))
                && kind == typeof(ChatWindow).GUID
                && ErrorHandler.Succeeded(one[0].GetProperty((int)__VSFPROPID.VSFPROPID_MultiInstanceToolNum, out var number))
                && (one[0].IsVisible() == VSConstants.S_OK || Find(Convert.ToInt32(number)) != null)
            )
                tabs[Convert.ToInt32(number)] = one[0];
        return tabs;
    }

    private static bool IsOpen(string session)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return All.Any(chat => chat.Session == session);
    }

    private static void CloseOthers(IReadOnlyCollection<OpenChat> chats, IEnumerable<int> windows)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var tabs = Tabs();
        var others = windows.Where(tabs.ContainsKey).Except(chats.Select(chat => chat.Window)).Except(asked).ToList();
        if (chats.Count == 0) others.Remove(All.Select(chat => chat.Number).Concat(others).FirstOrDefault());
        foreach (var id in others)
            if (string.IsNullOrEmpty(Find(id)?.Session)) tabs[id].CloseFrame((uint)__FRAMECLOSE.FRAMECLOSE_NoSave);
    }

    private static void Open(string folder, OpenChat chat)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var id = chat.Window;
        if (HasTab(id))
        {
            var there = Find(id);
            if (string.IsNullOrEmpty(there?.Session))
            {
                there?.Reveal(chat.Editor);
                return;
            }
            id = FreeNumber();
            if (HasTab(id)) return;
            Keep(folder, chat.Window, "", false);
            Keep(folder, id, chat.Session, chat.Editor);
        }
        Find(id, true)?.Reveal(chat.Editor);
    }
}
