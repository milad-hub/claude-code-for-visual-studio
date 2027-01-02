using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using Microsoft.VisualStudio.PlatformUI;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Events;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;
using ClaudeCode.Core;
using static ClaudeCode.Core.JsonFields;
using Task = System.Threading.Tasks.Task;

namespace ClaudeCode.VisualStudio;

internal sealed class ChatView : Grid, IDisposable
{
    private const string Origin = "https://claude-code.invalid/";
    private static readonly string[] EditingItems = { "undo", "redo", "cut", "copy", "paste", "selectAll", "copyLinkLocation" };
    private const string LogSource = "Claude Code";
    private readonly ConcurrentQueue<string> outgoing = new ConcurrentQueue<string>();
    private readonly FolderTrust trust = new FolderTrust();
    private readonly ChatController chat;
    private readonly Launcher launcher;
    private readonly FileOpener files;
    private readonly EditReview review;
    private readonly WorktreeActions worktrees;
    private readonly ActiveFile active;
    private readonly Notification notification;
    private readonly ChatWindow window;
    private readonly List<JsonObject> asked = new List<JsonObject>();
    private static int uses;
    private bool listening;
    private bool inEditorArea;
    private bool docked;
    private readonly ShortcutRouter shortcuts = new ShortcutRouter();
    private WebView2 web = new WebView2();
    private CoreWebView2? page;
    private StartProblem? problem;
    private string? chosen;
    private string? elsewhere;
    private string? interrupted;
    private bool reloaded;
    private int sending;
    private bool disposed;

    public ChatView(ChatWindow window)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        this.window = window;
        chat = new ChatController(Post, ClaudeLocator.Find, new SessionStore(), actions: CodeActions.Own)
        {
            OwnAdvisers = CodeActions.Advisers,
            SaveFiles = OpenDocuments.SaveAsync,
            Context = Context,
        };
        launcher = new Launcher(() => chat.Folder, Fail);
        notification = new Notification(ComeForward);
        files = new FileOpener(() => chat.Folder, Fail);
        review = new EditReview(chat, Send, Fail);
        worktrees = new WorktreeActions(chat, launcher, trust.IsTrusted, Send, Fail, Move);
        chat.Tools = VisualStudioTools.For(() => chat.Folder, Solution.Folder, trust.IsTrusted, () => chat.ReadsDebugger, chat.ConfirmAsync);
        DebuggerWatch.Start();
        SolutionEvents.OnAfterOpenSolution += SolutionChanged;
        SolutionEvents.OnAfterCloseSolution += SolutionChanged;
        SolutionEvents.OnAfterOpenFolder += SolutionChanged;
        SolutionEvents.OnAfterCloseFolder += SolutionChanged;
        VSColorTheme.ThemeChanged += ThemeChanged;
        TextSize.Changed += TextSizeChanged;
        Fonts.Changed += FontsChanged;
        SetResourceReference(TextElement.FontFamilyProperty, VsFonts.EnvironmentFontFamilyKey);
        PageFocus.Moved += FocusMoved;
        active = new ActiveFile(ActiveChanged);
        IsKeyboardFocusWithinChanged += (_, e) =>
        {
            if ((bool)e.NewValue) LastUse = ++uses;
        };
        Children.Add(shortcuts);
        Children.Add(web);
        IsVisibleChanged += ShownOrHidden;
    }

    public int LastUse { get; private set; }
    public bool Started { get; private set; }
    public string Session { get; private set; } = "";
    public string? Home => chat.Home;
    public string? Folder => chat.Folder;
    public string State { get; private set; } = "";
    public string Title { get; private set; } = "";

    public void Ask(JsonObject message)
    {
        if (listening) Send(message);
        else asked.Add(message);
    }

    public void ShowChats(JsonObject message)
    {
        if (listening) Send(message);
    }

    public void ShowPlace(bool editor, bool atSide)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (inEditorArea == editor && docked == atSide) return;
        inEditorArea = editor;
        docked = atSide;
        Remember();
        if (listening) SendPlace();
    }

    public void FocusInput()
    {
        LastUse = ++uses;
        if (problem != null)
        {
            problem.FocusRetry();
            return;
        }
        PageFocus.Enter(web);
        if (page != null) Post("{\"kind\":\"focus\"}");
    }

    public void Dispose()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (disposed) return;
        disposed = true;
        review.Dispose();
        notification.Dispose();
        SolutionEvents.OnAfterOpenSolution -= SolutionChanged;
        SolutionEvents.OnAfterCloseSolution -= SolutionChanged;
        SolutionEvents.OnAfterOpenFolder -= SolutionChanged;
        SolutionEvents.OnAfterCloseFolder -= SolutionChanged;
        VSColorTheme.ThemeChanged -= ThemeChanged;
        TextSize.Changed -= TextSizeChanged;
        Fonts.Changed -= FontsChanged;
        PageFocus.Moved -= FocusMoved;
        active.Dispose();
        chat.Dispose();
        web.Dispose();
    }

    protected override void OnPropertyChanged(DependencyPropertyChangedEventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        base.OnPropertyChanged(e);
        if (e.Property == TextElement.FontFamilyProperty && listening) SendTheme();
    }

    private void FocusMoved(UIElement next) => PageFocus.Leave(web, next);

    private void ShownOrHidden(object sender, DependencyPropertyChangedEventArgs e)
    {
        if (!Started && IsVisible) ThreadHelper.JoinableTaskFactory.StartOnIdle(OpenWhenShown).FileAndForget("claudeCode/shown");
    }

    private void OpenWhenShown()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (Started || disposed || !IsVisible) return;
        Started = true;
        IsVisibleChanged -= ShownOrHidden;
        Open();
    }

    private void Open()
    {
        web.PreviewKeyDown += shortcuts.Offer;
        ThreadHelper.JoinableTaskFactory.RunAsync(OpenAsync).FileAndForget("claudeCode/start");
    }

    private async Task OpenAsync()
    {
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
        try
        {
            await StartAsync();
        }
        catch (Exception error)
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
            ActivityLog.TryLogError(LogSource, error.ToString());
            Show(StartProblem.From(error, Retry, launcher.OpenLink));
        }
    }

    private void Show(StartProblem shown)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (disposed || problem != null) return;
        var focused = IsKeyboardFocusWithin;
        page = null;
        listening = false;
        ShowState("", Title);
        Children.Remove(web);
        web.Dispose();
        Children.Add(problem = shown);
        if (focused) shown.FocusRetry();
    }

    private void Retry()
    {
        var focused = IsKeyboardFocusWithin;
        Children.Remove(problem);
        problem = null;
        reloaded = false;
        web = new WebView2();
        Children.Add(web);
        Open();
        if (focused) web.Focus();
    }

    private async Task StartAsync()
    {
        web.DefaultBackgroundColor = ThemeColors.Background;
        var data = DataFolder.Of("WebView2");
        await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, data));
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
        if (disposed) return;
        var core = web.CoreWebView2;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(Origin, StringComparison.Ordinal);
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.ContextMenuRequested += KeepEditingItems;
        core.WebMessageReceived += Received;
        core.ProcessFailed += ProcessFailed;
        core.SetVirtualHostNameToFolderMapping(
            "claude-code.invalid",
            Path.Combine(Path.GetDirectoryName(typeof(ChatView).Assembly.Location)!, "web"),
            CoreWebView2HostResourceAccessKind.Deny
        );
        web.ZoomFactor = TextSize.Factor;
        page = core;
        core.Navigate(Origin + "index.html");
    }

    private void ProcessFailed(object sender, CoreWebView2ProcessFailedEventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var browser = e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited;
        if (page == null || !browser && e.ProcessFailedKind != CoreWebView2ProcessFailedKind.RenderProcessExited) return;
        ActivityLog.TryLogError(LogSource, $"{e.ProcessFailedKind}, {e.Reason}, exit code {e.ExitCode}");
        interrupted = chat.Session ?? interrupted;
        listening = false;
        var again = !browser && !reloaded;
        if (!again) page = null;
        ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(alwaysYield: true);
            if (!again) Show(StartProblem.Stopped(Retry, launcher.OpenLink));
            else if (page != null)
            {
                reloaded = true;
                page.Reload();
            }
        }).FileAndForget("claudeCode/stopped");
    }

    private static void KeepEditingItems(object sender, CoreWebView2ContextMenuRequestedEventArgs e)
    {
        for (var i = e.MenuItems.Count - 1; i >= 0; i--)
            if (!EditingItems.Contains(e.MenuItems[i].Name)) e.MenuItems.RemoveAt(i);
        e.Handled = e.MenuItems.Count == 0;
    }

    private void Received(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!e.Source.StartsWith(Origin, StringComparison.Ordinal)) return;
        try
        {
            using (var document = JsonDocument.Parse(e.WebMessageAsJson))
                if (Text(document.RootElement, "kind") == "drop") AttachDropped(e.AdditionalObjects);
                else Run(document.RootElement);
        }
        catch (Exception error)
        {
            ActivityLog.TryLogError(LogSource, error.ToString());
            Fail(error.Message);
        }
    }

    private void Run(JsonElement command)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (FolderTrust.IsNeededFor(Text(command, "kind")) && (chat.Folder == null || !trust.IsTrusted(chat.Folder)))
        {
            Fail("Trust this folder first.");
            return;
        }
        if (Text(command, "kind") == "send" && Unsaved(command) is { } unsaved)
        {
            Send(new JsonObject { ["kind"] = "notSent", ["id"] = Text(command, "id"), ["text"] = unsaved + " Save it, then send the message again." });
            return;
        }
        if (Text(command, "kind") == "answer" && Flag(command, "allow") == true)
        {
            var id = Text(command, "id") ?? "";
            var problem = review.TakeTyped(id);
            if (problem == null) chat.Handle(command);
            Send(new JsonObject { ["kind"] = "answered", ["id"] = id, ["problem"] = problem });
            return;
        }
        if (Text(command, "kind") == "pick")
        {
            chat.Handle(command);
            review.FollowPicks(Text(command, "id") ?? "");
            return;
        }
        if (!chat.Handle(command)) Act(command);
    }

    private void Act(JsonElement command)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        switch (Text(command, "kind"))
        {
            case "ready":
                review.Close();
                ShowState("", Title);
                SendTheme();
                Send(new JsonObject { ["kind"] = "about", ["host"] = StudioVersion.Text() });
                SendPlace();
                SendState();
                listening = true;
                foreach (var message in asked) Send(message);
                asked.Clear();
                ChatWindows.ShowStates();
                break;
            case "trust":
                if (chat.Folder != null) trust.Trust(chat.Folder);
                SendState();
                break;
            case "sessionShown":
                Session = Text(command, "id") ?? "";
                Remember();
                ChatWindows.ShowStates();
                break;
            case "chatState":
                ShowState(Text(command, "state") ?? "", Text(command, "title") ?? "");
                break;
            case "reopenChat":
                (window.Package as ClaudeCodePackage)?.Reopen();
                break;
            case "moveChat":
                var editor = Flag(command, "editor") == true;
                ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
                {
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(alwaysYield: true);
                    if (!disposed) window.Move(editor);
                }).FileAndForget("claudeCode/move");
                break;
            case "chooseFolder":
                ChooseFolder();
                break;
            case "attach":
                Attach();
                break;
            case "readFiles":
                ReadAgain(command);
                break;
            case "attention":
                CallUser(command);
                break;
            case "dictate":
                Dictation.Start();
                break;
            case "openFile":
                var opened = Text(command, "path") ?? "";
                if (ProjectFiles.Full(chat.Folder, opened) is { } folder && Directory.Exists(folder)) launcher.Reveal(folder);
                else files.Open(opened, Number(command, "line"), Number(command, "to"));
                break;
            case "textSize":
                TextSize.Step(Number(command, "step"));
                break;
            case "insertCode":
                if (active.Insert(Text(command, "text") ?? "") is { } refused) Fail(refused);
                break;
            case "previewEdit":
                review.Preview(Text(command, "id") ?? "");
                break;
            case "closePreview":
                review.Close();
                break;
            case "openChange":
                review.ShowChange(Text(command, "id") ?? "", Text(command, "path") ?? "");
                break;
            case "openTurnChange":
            case "undoChange":
                review.ReviewTurn(command, Text(command, "kind") == "undoChange");
                break;
            case "openLink":
                launcher.OpenLink(Text(command, "url") ?? "");
                break;
            case "installClaude":
                launcher.InstallClaude();
                break;
            case "openTerminal":
                launcher.OpenTerminal(Text(command, "account"), Text(command, "mcp"), Flag(command, "update") == true);
                break;
            case "remoteControl":
                HandOff(command);
                break;
            case "resumeTerminal":
                var place = chat.PlaceOf(Text(command, "id") ?? "") ?? chat.Home;
                if (chat.SessionFile(Text(command, "id") ?? "", false) == null) break;
                if (launcher.Terminal(" --resume " + Text(command, "id"), true, place) is { } resume) launcher.Start(resume);
                break;
            case "revealSession":
                if (chat.SessionFile(Text(command, "id") ?? "", Flag(command, "archived") == true) is { } shown) launcher.Reveal(shown);
                break;
            case "exportSession":
                ExportSession(Text(command, "id") ?? "", Flag(command, "archived") == true);
                break;
            case "importSessions":
                var chosenFiles = new OpenFileDialog
                {
                    Multiselect = true,
                    Title = "Import Claude Code sessions",
                    Filter = "Claude Code sessions (*.jsonl)|*.jsonl",
                };
                if (chosenFiles.ShowDialog() == true)
                    chat.Import(chosenFiles.FileNames);
                break;
            case "openClaudeFile":
                files.OpenClaudeFile(Text(command, "which"));
                break;
            case "openFolder":
                launcher.OpenFolder(Text(command, "path") ?? "");
                break;
            default:
                worktrees.Handle(command);
                break;
        }
    }

    private string? Unsaved(JsonElement command)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return SaveHook.These(chat.Folder, Attachments.Paths(command).ToArray()) is { } wanted ? OpenDocuments.Save(wanted) : null;
    }

    private void Post(string message)
    {
        outgoing.Enqueue(message);
        if (Interlocked.Exchange(ref sending, 1) == 0) ThreadHelper.JoinableTaskFactory.RunAsync(FlushAsync).FileAndForget("claudeCode/post");
    }

    private async Task FlushAsync()
    {
        while (true)
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(alwaysYield: true);
            var slice = Stopwatch.StartNew();
            while (slice.ElapsedMilliseconds < 15 && outgoing.TryDequeue(out var message)) Deliver(message);
            if (outgoing.IsEmpty)
            {
                Interlocked.Exchange(ref sending, 0);
                if (outgoing.IsEmpty || Interlocked.Exchange(ref sending, 1) != 0) return;
            }
            await Task.Delay(5);
        }
    }

    private void Deliver(string message)
    {
        if (disposed || page == null) return;
        try
        {
            page.PostWebMessageAsJson(message);
        }
        catch (Exception error) when (error is ArgumentException or InvalidOperationException or COMException)
        {
        }
    }

    private void Send(JsonObject message) => Post(message.ToJsonString());
    private void Fail(string text) => Send(new JsonObject { ["kind"] = "error", ["text"] = text });

    private void Move(string? tree, string session)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (disposed) return;
        elsewhere = tree;
        SendState(session);
    }

    private void SendState(string? session = null)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var before = chat.Home;
        chat.Home = chosen ?? Solution.Folder();
        if (before != null && chat.Home != null && before != chat.Home)
        {
            ChatWindows.Keep(before, window.Number, "", false);
            elsewhere = null;
        }
        var resume = session ?? (chat.Home == before && interrupted != null ? interrupted : Remembered());
        interrupted = null;
        if (!string.IsNullOrEmpty(resume) && chat.PlaceOf(resume!) is { } place) elsewhere = place;
        if (elsewhere == chat.Home || !Directory.Exists(elsewhere)) elsewhere = null;
        chat.Folder = elsewhere ?? chat.Home;
        Session = resume ?? "";
        Send(new JsonObject
        {
            ["kind"] = "state",
            ["folder"] = chat.Folder,
            ["trusted"] = chat.Folder != null && trust.IsTrusted(chat.Folder),
            ["installed"] = ClaudeLocator.Find() != null,
            ["resume"] = resume,
            ["tree"] = Worktrees.NameOf(chat.Folder),
            ["treeShown"] = Worktrees.NameOf(chat.Folder) == Worktrees.NameOf(Solution.Folder()),
            ["solution"] = Solution.Name(),
        });
        SendActive();
    }

    private string? Remembered()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return chosen == null && chat.Home != null ? ChatWindows.Session(chat.Home, window.Number) : null;
    }

    private void Remember()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (listening && chosen == null && chat.Home != null) ChatWindows.Keep(chat.Home, window.Number, Session, inEditorArea);
    }

    private void ShowState(string state, string title)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        State = state;
        if (state == "working") notification.Hide();
        Title = chat.Name = title;
        ChatWindows.ShowStates();
    }

    private void CallUser(JsonElement command)
    {
        if (Taskbar.InFront()) return;
        if (Flag(command, "flash") == true) Taskbar.Flash();
        if (Flag(command, "notify") == true) notification.Show(Text(command, "why") ?? "", Title);
    }

    private void ComeForward() =>
        ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
            if (!disposed) window.ComeForward();
        }).FileAndForget("claudeCode/notification");

    private void SendPlace() => Send(new JsonObject { ["kind"] = "place", ["editor"] = inEditorArea, ["docked"] = docked });

    private void SendTheme()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        web.DefaultBackgroundColor = ThemeColors.Background;
        Send(ThemeColors.Message());
    }

    private void ActiveChanged()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (listening) SendActive();
    }

    private void SendActive()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var file = Shared(out _);
        var shown = file == null ? null : new JsonObject { ["name"] = Path.GetFileName(file.Value.Path), ["path"] = file.Value.Path };
        if (shown != null && file!.Value.From > 0)
        {
            shown["from"] = file.Value.From;
            shown["to"] = file.Value.To;
        }
        Send(new JsonObject { ["kind"] = "active", ["file"] = shown, ["editor"] = active.Editor });
    }

    private (string Path, int From, int To)? Shared(out string? text)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        text = null;
        return chat.Folder != null && active.Read(out text) is { } file && SharedContext.Inside(chat.Folder, file.Path) && trust.IsTrusted(chat.Folder)
            ? file
            : ((string, int, int)?)null;
    }

    private string? Context()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!(Shared(out var text) is { } file)) return null;
        return file.From > 0 ? SharedContext.Selected(file.Path, file.From, file.To, text) : SharedContext.Opened(file.Path);
    }

    private void ThemeChanged(ThemeChangedEventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        SendTheme();
    }

    private void FontsChanged(object sender, EventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (listening) SendTheme();
    }

    private void TextSizeChanged(object sender, EventArgs e) => web.ZoomFactor = TextSize.Factor;

    private void SolutionChanged(object sender, EventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        chosen = null;
        Send(new JsonObject { ["kind"] = "folderChanged", ["folder"] = Solution.Folder(), ["solution"] = Solution.Name() });
    }

    private void ChooseFolder()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        using (var dialog = new System.Windows.Forms.FolderBrowserDialog { SelectedPath = chat.Folder ?? "", Description = "Choose the folder for this chat" })
            if (dialog.ShowDialog() == System.Windows.Forms.DialogResult.OK)
            {
                chosen = dialog.SelectedPath;
                SendState();
            }
    }

    private void Attach()
    {
        var dialog = new OpenFileDialog { Multiselect = true, InitialDirectory = chat.Folder ?? "" };
        if (dialog.ShowDialog() != true) return;
        Send(new JsonObject { ["kind"] = "attached", ["files"] = Attachments.Read(dialog.FileNames, Fail) });
    }

    private void AttachDropped(IReadOnlyList<object>? dropped)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var files = dropped?.OfType<CoreWebView2File>().Select(file => file.Path).Where(path => !string.IsNullOrEmpty(path)).ToArray();
        var paths = files?.Length > 0 ? files : SolutionItems.Dragged();
        if (Attachments.Added(paths, Fail) is { } added) Send(added);
        else Fail("This cannot be attached. Drop files, folders or projects.");
    }

    private void ReadAgain(JsonElement command) =>
        Send(new JsonObject { ["kind"] = "filesRead", ["files"] = Attachments.Read(Attachments.Again(command), Fail) });

    private void ExportSession(string id, bool archived)
    {
        if (chat.SessionFile(id, archived) == null)
            return;
        var dialog = new SaveFileDialog
        {
            Title = "Export Claude Code session",
            FileName = id + ".jsonl",
            Filter = "Claude Code sessions (*.jsonl)|*.jsonl",
            OverwritePrompt = false,
        };
        if (dialog.ShowDialog() == true)
            chat.Export(id, archived, dialog.FileName);
    }

    private void HandOff(JsonElement command)
    {
        string id = Text(command, "id") ?? "", extra;
        try
        {
            extra =
                " "
                + ClaudeProtocol.RemoteArguments(
                    new StartOptions
                    {
                        ResumeId = id,
                        Model = Text(command, "model"),
                        Effort = Text(command, "effort"),
                        Mode = Text(command, "mode"),
                        Browser = Flag(command, "browser") == true,
                    }
                );
        }
        catch (ArgumentException error)
        {
            Fail(error.Message);
            return;
        }
        if (!(launcher.Terminal(extra, true) is { } start)) return;
        Send(new JsonObject { ["kind"] = "handedOff", ["id"] = id });
        ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
        {
            if (await chat.Release(TimeSpan.FromSeconds(6))) launcher.Start(start);
            else Fail("The chat did not stop in time, so no terminal was opened. Continue here, then try again.");
        }).FileAndForget("claudeCode/handoff");
    }
}
