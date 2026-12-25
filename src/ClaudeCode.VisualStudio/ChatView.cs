using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Windows.Controls;
using Microsoft.VisualBasic.FileIO;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.PlatformUI;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Events;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;
using ClaudeCode.Core;
using Task = System.Threading.Tasks.Task;

namespace ClaudeCode.VisualStudio
{
    internal sealed class ChatView : Grid, IDisposable
    {
        private const string Origin = "https://claude-code.invalid/";
        private static readonly string[] EditingItems = { "undo", "redo", "cut", "copy", "paste", "selectAll", "copyLinkLocation" };
        private const string LogSource = "Claude Code";
        private const int MaxEmbedded = 5 * 1024 * 1024;
        private readonly ConcurrentQueue<string> outgoing = new ConcurrentQueue<string>();
        private readonly FolderTrust trust = new FolderTrust();
        private readonly ChatController chat;
        private readonly DiffWindows diffs = new DiffWindows();
        private readonly IReadOnlyList<Tool> tools;
        private readonly ActiveFile active;
        private readonly List<JsonObject> asked = new List<JsonObject>();
        private static int uses;
        private bool listening;
        private WebView2CompositionControl web = new WebView2CompositionControl();
        private CoreWebView2? page;
        private StartProblem? problem;
        private string? chosen;
        private string? interrupted;
        private bool reloaded;
        private string preview = "";
        private int sending;
        private int picks;
        private bool disposed;

        public ChatView()
        {
            chat = new ChatController(Post, ClaudeLocator.Find, new SessionStore()) { SaveFiles = OpenDocuments.SaveAsync, Context = Context };
            tools = VisualStudioTools.For(() => chat.Folder, SolutionFolder, trust.IsTrusted, () => chat.ReadsDebugger, chat.ConfirmAsync);
            DebuggerWatch.Start();
            SolutionEvents.OnAfterOpenSolution += SolutionChanged;
            SolutionEvents.OnAfterCloseSolution += SolutionChanged;
            SolutionEvents.OnAfterOpenFolder += SolutionChanged;
            SolutionEvents.OnAfterCloseFolder += SolutionChanged;
            VSColorTheme.ThemeChanged += ThemeChanged;
            diffs.Edited = (key, state) =>
            {
                if (key == "edit:" + preview) Send(new JsonObject { ["kind"] = "edited", ["id"] = preview, ["state"] = state });
            };
            active = new ActiveFile(() =>
            {
                if (listening) SendActive();
            });
            IsKeyboardFocusWithinChanged += (_, e) =>
            {
                if ((bool)e.NewValue) LastUse = ++uses;
            };
            Open();
        }

        public int LastUse { get; private set; }

        public void Ask(JsonObject message)
        {
            if (listening) Send(message);
            else asked.Add(message);
        }

        private void Open()
        {
            web.PreviewKeyDown += ShortcutRouter.Offer;
            Children.Add(web);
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
                Show(StartProblem.From(error, Retry, OpenLink));
            }
        }

        private void Show(StartProblem shown)
        {
            if (disposed || problem != null) return;
            var focused = IsKeyboardFocusWithin;
            page = null;
            listening = false;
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
            web = new WebView2CompositionControl();
            Open();
            if (focused) web.Focus();
        }

        public void Dispose()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (disposed) return;
            disposed = true;
            diffs.Dispose();
            SolutionEvents.OnAfterOpenSolution -= SolutionChanged;
            SolutionEvents.OnAfterCloseSolution -= SolutionChanged;
            SolutionEvents.OnAfterOpenFolder -= SolutionChanged;
            SolutionEvents.OnAfterCloseFolder -= SolutionChanged;
            VSColorTheme.ThemeChanged -= ThemeChanged;
            active.Dispose();
            chat.Dispose();
            web.Dispose();
        }

        public void FocusInput()
        {
            LastUse = ++uses;
            if (problem != null)
            {
                problem.FocusRetry();
                return;
            }
            web.Focus();
            if (page != null) Post("{\"kind\":\"focus\"}");
        }

        private async Task StartAsync()
        {
            web.DefaultBackgroundColor = VSColorTheme.GetThemedColor(EnvironmentColors.ToolWindowBackgroundColorKey);
            var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClaudeCodeUnofficial", "WebView2");
            await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, data));
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
            if (disposed) return;
            var core = web.CoreWebView2;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(Origin, StringComparison.Ordinal);
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
            core.ContextMenuRequested += KeepEditingItems;
            core.WebMessageReceived += Received;
            core.ProcessFailed += ProcessFailed;
            core.SetVirtualHostNameToFolderMapping("claude-code.invalid", Path.Combine(Path.GetDirectoryName(typeof(ChatView).Assembly.Location)!, "web"), CoreWebView2HostResourceAccessKind.Deny);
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
                if (!again) Show(StartProblem.Stopped(Retry, OpenLink));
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
            using (var document = JsonDocument.Parse(e.WebMessageAsJson))
            {
                var command = document.RootElement;
                if (NeedsTrust(Text(command, "kind")) && (chat.Folder == null || !trust.IsTrusted(chat.Folder)))
                {
                    SendError("Trust this folder first.");
                    return;
                }
                if (Text(command, "kind") == "start") chat.Tools = chat.Folder != null && trust.IsTrusted(chat.Folder) ? tools : Array.Empty<Tool>();
                if (Text(command, "kind") == "send" && Unsaved(command) is { } unsaved)
                {
                    Send(new JsonObject { ["kind"] = "notSent", ["id"] = Text(command, "id"), ["text"] = unsaved + " Save it, then send the message again." });
                    return;
                }
                if (Text(command, "kind") == "answer" && command.TryGetProperty("allow", out var allow) && allow.ValueKind == JsonValueKind.True)
                {
                    var id = Text(command, "id") ?? "";
                    var problem = TakeTyped(id);
                    if (problem == null) chat.Handle(command);
                    Send(new JsonObject { ["kind"] = "answered", ["id"] = id, ["problem"] = problem });
                    return;
                }
                if (Text(command, "kind") == "pick")
                {
                    chat.Handle(command);
                    FollowPicks(Text(command, "id") ?? "");
                    return;
                }
                if (chat.Handle(command)) return;
                switch (Text(command, "kind"))
                {
                    case "ready":
                        preview = "";
                        diffs.ClosePreviews();
                        SendTheme();
                        SendState();
                        listening = true;
                        foreach (var message in asked) Send(message);
                        asked.Clear();
                        break;
                    case "trust":
                        if (chat.Folder != null) trust.Trust(chat.Folder);
                        SendState();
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
                        Taskbar.Flash();
                        break;
                    case "dictate":
                        Dictation.Start();
                        break;
                    case "openFile":
                        OpenFile(Text(command, "path") ?? "", Number(command, "line"), Number(command, "to"));
                        break;
                    case "previewEdit":
                        if (preview == Text(command, "id") && diffs.Activate("edit:" + preview)) break;
                        preview = Text(command, "id") ?? "";
                        diffs.ClosePreviews();
                        ShowDiff("edit:" + preview, preview, null);
                        break;
                    case "closePreview":
                        preview = "";
                        diffs.ClosePreviews();
                        break;
                    case "openChange":
                        ShowDiff("change:" + Text(command, "path"), Text(command, "id") ?? "", Text(command, "path") ?? "");
                        break;
                    case "openTurnChange":
                    case "undoChange":
                        ReviewTurn(command, Text(command, "kind") == "undoChange");
                        break;
                    case "openLink":
                        OpenLink(Text(command, "url") ?? "");
                        break;
                    case "openTerminal":
                        OpenTerminal(Text(command, "account"), Text(command, "mcp"), command.TryGetProperty("update", out var update) && update.ValueKind == JsonValueKind.True);
                        break;
                    case "remoteControl":
                        HandOff(command);
                        break;
                    case "resumeTerminal":
                        if (chat.SessionFile(Text(command, "id") ?? "", false) != null && TerminalStart(" --resume " + Text(command, "id"), true) is { } resume) Launch(resume);
                        break;
                    case "revealSession":
                        if (chat.SessionFile(Text(command, "id") ?? "", Archived(command)) is { } shown) Launch(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), $"/select,\"{shown}\"") { UseShellExecute = false });
                        break;
                    case "exportSession":
                        ExportSession(Text(command, "id") ?? "", Archived(command));
                        break;
                    case "importSessions":
                        var chosenFiles = new OpenFileDialog { Multiselect = true, Title = "Import Claude Code sessions", Filter = "Claude Code sessions (*.jsonl)|*.jsonl" };
                        if (chosenFiles.ShowDialog() == true) chat.Import(chosenFiles.FileNames);
                        break;
                    case "openClaudeFile":
                        OpenClaudeFile(Text(command, "which"));
                        break;
                    case "openFolder":
                        OpenFolder(Text(command, "path") ?? "");
                        break;
                }
            }
        }

        private string? TakeTyped(string id)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (preview != id || !(diffs.Typed("edit:" + id) is { } typed)) return null;
            if (OpenDocuments.IsUnsaved(typed.Shown.Path)) return $"{Path.GetFileName(typed.Shown.Path)} has unsaved changes in the editor, so nothing was written. Answer No, or close the diff to use Claude's edit.";
            try
            {
                chat.Change(id, typed.Shown, typed.Text);
                return null;
            }
            catch (Exception error) when (error is InvalidOperationException || error is IOException || error is UnauthorizedAccessException)
            {
                return error.Message;
            }
        }

        private string? Unsaved(JsonElement command)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!command.TryGetProperty("paths", out var paths) || paths.ValueKind != JsonValueKind.Array) return null;
            var wanted = SaveHook.These(chat.Folder, paths.EnumerateArray().Where(p => p.ValueKind == JsonValueKind.String).Select(p => p.GetString()).ToArray());
            return wanted == null ? null : OpenDocuments.Save(wanted);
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
            catch (Exception error) when (error is ArgumentException || error is InvalidOperationException || error is COMException)
            {
            }
        }

        private void Send(JsonObject message) => Post(message.ToJsonString());

        private void SendState()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            var before = chat.Folder;
            chat.Folder = chosen ?? SolutionFolder();
            var resume = chat.Folder == before ? interrupted : null;
            interrupted = null;
            Send(new JsonObject
            {
                ["kind"] = "state",
                ["folder"] = chat.Folder,
                ["trusted"] = chat.Folder != null && trust.IsTrusted(chat.Folder),
                ["installed"] = ClaudeLocator.Find() != null,
                ["resume"] = resume,
                ["solution"] = SolutionName(),
            });
            SendActive();
        }

        private (string Path, int From, int To)? Shared(out string? text)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            text = null;
            return chat.Folder != null && active.Read(out text) is { } file && SharedContext.Inside(chat.Folder, file.Path) && trust.IsTrusted(chat.Folder) ? file : ((string, int, int)?)null;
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
            Send(new JsonObject { ["kind"] = "active", ["file"] = shown });
        }

        private string? Context()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!(Shared(out var text) is { } file)) return null;
            return file.From > 0 ? SharedContext.Selected(file.Path, file.From, file.To, text) : SharedContext.Opened(file.Path);
        }

        private void SendTheme()
        {
            var background = VSColorTheme.GetThemedColor(EnvironmentColors.ToolWindowBackgroundColorKey);
            web.DefaultBackgroundColor = background;
            Send(new JsonObject
            {
                ["kind"] = "theme",
                ["background"] = Hex(background),
                ["text"] = Hex(VSColorTheme.GetThemedColor(EnvironmentColors.ToolWindowTextColorKey)),
                ["link"] = Hex(VSColorTheme.GetThemedColor(EnvironmentColors.PanelHyperlinkColorKey)),
                ["highlight"] = Hex(VSColorTheme.GetThemedColor(CommonDocumentColors.ListItemBorderFocusedColorKey)),
                ["button"] = Hex(VSColorTheme.GetThemedColor(CommonControlsColors.ButtonDefaultColorKey)),
                ["dark"] = background.GetBrightness() < 0.5,
            });
        }

        private static string Hex(System.Drawing.Color color) => $"#{color.R:x2}{color.G:x2}{color.B:x2}";

        private void ThemeChanged(ThemeChangedEventArgs e) => SendTheme();

        private void SolutionChanged(object sender, EventArgs e)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            chosen = null;
            Send(new JsonObject { ["kind"] = "folderChanged", ["folder"] = SolutionFolder(), ["solution"] = SolutionName() });
        }

        private static string? SolutionName()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return Package.GetGlobalService(typeof(SVsSolution)) is IVsSolution solution ? Path.GetFileNameWithoutExtension(Builder.SolutionFile(solution)) : null;
        }

        private static string? SolutionFolder()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!(Package.GetGlobalService(typeof(SVsSolution)) is IVsSolution solution)) return null;
            return ErrorHandler.Succeeded(solution.GetSolutionInfo(out var folder, out _, out _)) && Directory.Exists(folder) ? Path.GetFullPath(folder).TrimEnd('\\') : null;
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
            Send(new JsonObject { ["kind"] = "attached", ["files"] = Attached(dialog.FileNames) });
        }

        private void ReadAgain(JsonElement command)
        {
            if (!command.TryGetProperty("paths", out var paths) || paths.ValueKind != JsonValueKind.Array) return;
            var wanted = paths.EnumerateArray().Where(p => p.ValueKind == JsonValueKind.String).Select(p => ProjectFiles.OnDrive(p.GetString())).OfType<string>().Where(p => EmbeddedType(p) != null && File.Exists(p)).Take(20);
            Send(new JsonObject { ["kind"] = "filesRead", ["files"] = Attached(wanted) });
        }

        private JsonArray Attached(IEnumerable<string> names)
        {
            var files = new JsonArray();
            try
            {
                foreach (var file in names)
                {
                    var attached = new JsonObject { ["name"] = Path.GetFileName(file), ["path"] = file };
                    if (EmbeddedType(file) is { } type && new FileInfo(file).Length <= MaxEmbedded)
                    {
                        attached["mediaType"] = type;
                        attached["data"] = Convert.ToBase64String(File.ReadAllBytes(file));
                    }
                    files.Add(attached);
                }
            }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
            {
                SendError(error.Message);
            }
            return files;
        }

        private static string? EmbeddedType(string file)
        {
            switch (Path.GetExtension(file).ToLowerInvariant())
            {
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".gif": return "image/gif";
                case ".webp": return "image/webp";
                case ".pdf": return "application/pdf";
                default: return null;
            }
        }

        private void OpenFile(string path, int line, int to)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            var file = ProjectFiles.Resolve(chat.Folder, path);
            if (file == null)
            {
                SendError($"File not found: {path}");
                return;
            }
            try
            {
                VsShellUtilities.OpenDocument(ServiceProvider.GlobalProvider, file, VSConstants.LOGVIEWID_TextView, out _, out _, out _, out var view);
                if (line <= 0 || view == null) return;
                view.SetCaretPos(line - 1, 0);
                if (to >= line && ErrorHandler.Succeeded(view.GetBuffer(out var text)) && ErrorHandler.Succeeded(text.GetLengthOfLine(to - 1, out var length))) view.SetSelection(line - 1, 0, to - 1, length);
                view.CenterLines(line - 1, Math.Max(1, to - line + 1));
            }
            catch (COMException error)
            {
                SendError($"Could not open {path}. {error.Message}");
            }
        }

        private void FollowPicks(string id)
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
                catch (Exception error) when (error is IOException || error is UnauthorizedAccessException || error is COMException || error is ArgumentException)
                {
                    SendError($"Could not update the changes. {error.Message}");
                }
            }).FileAndForget("claudeCode/pick");
        }

        private void ReviewTurn(JsonElement command, bool undo)
        {
            string id = Text(command, "id") ?? "", prompt = Text(command, "prompt") ?? "", path = Text(command, "path") ?? "", key = "turn:" + prompt + path;
            var next = Text(command, "next");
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
                        found.Undo(file => FileSystem.DeleteFile(file, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin));
                    }
                    if (undo && problem != null && found != null) diffs.Show(key, found.Change, false, true);
                }
                catch (Exception error) when (error is InvalidOperationException || error is IOException || error is UnauthorizedAccessException || error is OperationCanceledException || error is COMException || error is JsonException || error is ArgumentException)
                {
                    problem = error.Message;
                }
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                if (disposed) return;
                if (undo) Send(new JsonObject { ["kind"] = "undone", ["id"] = id, ["prompt"] = prompt, ["problem"] = problem });
                else if (problem != null) SendError($"Could not show the changes. {problem}");
            }).FileAndForget("claudeCode/turn");
        }

        private void ShowDiff(string key, string id, string? path) =>
            ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
            {
                var picked = picks;
                try
                {
                    var change = await Task.Run(() => path == null ? chat.Proposed(id) : chat.Changes(id).FirstOrDefault(c => c.Path == path));
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                    if (disposed || change == null || (path == null && preview != id)) return;
                    diffs.Show(key, change, path == null);
                    if (path == null && picked != picks) FollowPicks(id);
                }
                catch (Exception error) when (error is IOException || error is UnauthorizedAccessException || error is COMException || error is JsonException || error is ArgumentException)
                {
                    SendError($"Could not open the changes. {error.Message}");
                }
            }).FileAndForget("claudeCode/diff");

        private void OpenLink(string url)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || !new[] { "http", "https", "mailto" }.Contains(uri.Scheme)) return;
            try
            {
                Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true })?.Dispose();
            }
            catch (Win32Exception error)
            {
                SendError(error.Message);
            }
        }

        private static bool NeedsTrust(string? kind) => new[] { "plugins", "pluginChange", "pluginOptions", "setPluginOptions", "pluginSearch", "openTerminal", "remoteControl", "resumeTerminal", "addRule", "removeRule", "saveHook", "removeHook", "addStyle", "setSkill", "setAutoMemory", "addMcp", "removeMcp", "undoChange" }.Contains(kind);

        private static string Config => SessionStore.DefaultConfigFolder();

        private static bool Archived(JsonElement command) =>
            command.TryGetProperty("archived", out var archived) && archived.ValueKind == JsonValueKind.True;

        private void ExportSession(string id, bool archived)
        {
            if (chat.SessionFile(id, archived) == null) return;
            var dialog = new SaveFileDialog { Title = "Export Claude Code session", FileName = id + ".jsonl", Filter = "Claude Code sessions (*.jsonl)|*.jsonl", OverwritePrompt = false };
            if (dialog.ShowDialog() == true) chat.Export(id, archived, dialog.FileName);
        }

        private void HandOff(JsonElement command)
        {
            string id = Text(command, "id") ?? "", extra;
            try
            {
                extra = " " + ClaudeProtocol.RemoteArguments(new StartOptions { ResumeId = id, Model = Text(command, "model"), Effort = Text(command, "effort"), Mode = Text(command, "mode"), Browser = command.TryGetProperty("browser", out var browser) && browser.ValueKind == JsonValueKind.True });
            }
            catch (ArgumentException error)
            {
                SendError(error.Message);
                return;
            }
            if (!(TerminalStart(extra, true) is { } start)) return;
            Send(new JsonObject { ["kind"] = "handedOff", ["id"] = id });
            ThreadHelper.JoinableTaskFactory.RunAsync(async () =>
            {
                if (await chat.Release(TimeSpan.FromSeconds(6))) Launch(start);
                else SendError("The chat did not stop in time, so no terminal was opened. Continue here, then try again.");
            }).FileAndForget("claudeCode/handoff");
        }

        private void OpenTerminal(string? account, string? mcp, bool update)
        {
            if (mcp != null && !McpServers.IsLoginName(mcp))
            {
                SendError("Sign in to this server from a terminal with claude mcp login.");
                return;
            }
            var extra = update ? " update" : mcp != null ? $" mcp login \"{mcp}\"" : account == "login" ? " auth login" : account == "logout" ? " auth logout" : "";
            if (TerminalStart(extra, !update) is { } start) Launch(start);
        }

        private ProcessStartInfo? TerminalStart(string extra, bool tab)
        {
            var executable = ClaudeLocator.Find();
            var folder = chat.Folder;
            if (executable == null || folder == null || !Directory.Exists(folder))
            {
                SendError(executable == null ? "The claude command was not found." : "Open a folder first.");
                return null;
            }
            var terminal = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WindowsApps", "wt.exe");
            if (executable.IndexOfAny(new[] { '"', '%' }) >= 0 || executable.Any(char.IsControl))
            {
                SendError("The path of the claude command has characters a terminal cannot run.");
                return null;
            }
            var start = tab && File.Exists(terminal) && executable.IndexOf(';') < 0
                ? new ProcessStartInfo(terminal, $"new-tab -d . \"{executable}\"{extra}")
                : new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), $"/d /v:off /s /k \"\"{executable}\"{extra}\"");
            start.WorkingDirectory = folder;
            start.UseShellExecute = false;
            return start;
        }

        private void Launch(ProcessStartInfo start)
        {
            try
            {
                Process.Start(start)?.Dispose();
            }
            catch (Win32Exception error)
            {
                SendError(error.Message);
            }
        }

        private void OpenClaudeFile(string? which)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            var file = which == "user" ? Path.Combine(Config, "CLAUDE.md")
                : which == "settings" ? Path.Combine(Config, "settings.json")
                : which == "project" && chat.Folder != null ? Path.Combine(chat.Folder, "CLAUDE.md")
                : null;
            if (file == null) return;
            try
            {
                if (!File.Exists(file))
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                    using (new FileStream(file, FileMode.CreateNew)) { }
                    if (which == "settings") File.WriteAllText(file, "{}\n");
                }
                VsShellUtilities.OpenDocument(ServiceProvider.GlobalProvider, file);
            }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException || error is COMException)
            {
                SendError($"Could not open {file}. {error.Message}");
            }
        }

        private void OpenFolder(string path)
        {
            try
            {
                var full = Path.GetFullPath(path).TrimEnd('\\');
                var claude = Path.GetFullPath(Config).TrimEnd('\\');
                if (!full.StartsWith(claude + "\\", StringComparison.OrdinalIgnoreCase) && !full.Equals(claude, StringComparison.OrdinalIgnoreCase)) return;
                Directory.CreateDirectory(full);
                Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), $"\"{full}\"") { UseShellExecute = false })?.Dispose();
            }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException || error is ArgumentException || error is NotSupportedException || error is Win32Exception)
            {
                SendError(error.Message);
            }
        }

        private void SendError(string text) => Send(new JsonObject { ["kind"] = "error", ["text"] = text });

        private static int Number(JsonElement element, string name) => element.TryGetProperty(name, out var value) && value.TryGetInt32(out var number) ? number : 0;

        private static string? Text(JsonElement element, string name) =>
            element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }
}
