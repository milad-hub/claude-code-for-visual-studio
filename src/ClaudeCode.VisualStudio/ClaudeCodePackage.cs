using System;
using System.Collections.Generic;
using System.ComponentModel.Design;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using System.Threading;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using ClaudeCode.Core;
using Task = System.Threading.Tasks.Task;

namespace ClaudeCode.VisualStudio;

[PackageRegistration(UseManagedResourcesOnly = true, AllowsBackgroundLoading = true)]
[InstalledProductRegistration("#110", "#112", "0.2.2")]
[ProvideBindingPath]
[ProvideMenuResource("Menus.ctmenu", 1)]
[ProvideUIContextRule(
    CodeActions.Context,
    "Own actions for code",
    "started & own",
    new[] { "started", "own" },
    new[] { VSConstants.UICONTEXT.ShellInitialized_string, CodeActions.Setting }
)]
[ProvideAutoLoad(CodeActions.Context, PackageAutoLoadFlags.BackgroundLoad)]
[ProvideToolWindow(typeof(ChatWindow), Style = VsDockStyle.Tabbed, Window = "3ae79031-e1bc-11d0-8f78-00a0c9110057", MultiInstances = true)]
[Guid(PackageGuid)]
public sealed class ClaudeCodePackage : AsyncPackage
{
    public const string PackageGuid = "8E2F3F7A-5C43-4D0B-9C57-0E9A4D5B1C21";
    private const int MostItems = 20;
    private static readonly Guid Commands = new Guid("D1B6A7C2-2F0E-4E55-8E0E-6B5B0B7C3A42");

    protected override async Task InitializeAsync(CancellationToken cancellationToken, IProgress<ServiceProgressData> progress)
    {
        await JoinableTaskFactory.SwitchToMainThreadAsync(cancellationToken);
        DataFolder.Start();
        CodeActions.Start(this);
        TextSize.Start(this);
        ChatWindows.Start(this);
        if (!(await GetServiceAsync(typeof(IMenuCommandService)) is OleMenuCommandService menu)) return;
        menu.AddCommand(new MenuCommand((_, _) => Show(() => 0), new CommandID(Commands, 0x0100)));
        menu.AddCommand(new MenuCommand((_, _) => Show(ChatWindows.FreeNumber), new CommandID(Commands, 0x0101)));
        AddCommand(menu, 0x0110, () => SendCode("add"), () => Selection.Available);
        AddCommand(menu, 0x0111, () => SendCode("explain"), () => Selection.Available);
        AddCommand(menu, 0x0112, () => SendCode("fix"), () => Selection.Available);
        AddCommand(menu, 0x0113, () => SendCode("review"), () => Selection.Available);
        AddCommand(menu, 0x0114, () => SendCode("test"), () => Selection.Available);
        AddCommand(menu, 0x0115, () => SendCode("document"), () => Selection.Available);
        for (var i = 0; i < OwnActions.Most; i++) AddOwnCommand(menu, i);
        AddCommand(menu, 0x0120, () => SendErrors("fix"), () => ErrorList.HasSelection);
        AddCommand(menu, 0x0121, () => SendErrors("add"), () => ErrorList.HasSelection);
        menu.AddCommand(new MenuCommand((_, _) => SendItems(), new CommandID(Commands, 0x0130)));
        AddCommand(menu, 0x0150, () => SendOutput("explain"), () => OutputText.Available);
        AddCommand(menu, 0x0151, () => SendOutput("add"), () => OutputText.Available);
    }

    protected override int QueryClose(out bool canClose)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        ChatWindows.HideStates();
        return base.QueryClose(out canClose);
    }

    private void SendItems()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var paths = SolutionItems.Selected();
        var problem = "Claude Code: nothing on disk is selected.";
        var files = Attachments.Read(paths.Take(MostItems), text => problem = $"Claude Code: {text}");
        if (files.Count == 0) Say(problem);
        else Ask(new JsonObject { ["kind"] = "code", ["action"] = "add", ["files"] = files, ["more"] = Math.Max(0, paths.Count - MostItems) });
    }

    private void SendOutput(string action)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (OutputText.Take() is { } output)
        {
            output["action"] = action;
            Ask(output);
        }
        else Say("Claude Code: the Output window shows no text.");
    }

    private void Say(string? problem)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        (GetService(typeof(SVsStatusbar)) as IVsStatusbar)?.SetText(problem);
    }

    private static void AddCommand(OleMenuCommandService menu, int id, Action run, Func<bool> available, Func<string?>? name = null)
    {
        var command = new OleMenuCommand((_, _) => run(), new CommandID(Commands, id));
        command.BeforeQueryStatus += (_, _) =>
        {
            command.Visible = command.Enabled = available();
            if (name?.Invoke() is { } text) command.Text = text.Replace("&", "&&");
        };
        menu.AddCommand(command);
    }

    private void AddOwnCommand(OleMenuCommandService menu, int index)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        OwnAction? Action() => CodeActions.Own.ForMenu().ElementAtOrDefault(index);
        AddCommand(menu, 0x0140 + index, () => SendCode("own", Action()?.Prompt), () => Action() != null && Selection.Available, () => Action()?.Name);
    }

    private void SendErrors(string action)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!ErrorList.HasSelection) return;
        AskErrors(action, ErrorList.Picked());
    }

    private void AskErrors(string action, JsonObject picked)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        picked["kind"] = "errors";
        picked["action"] = action;
        Ask(picked);
    }

    private void SendCode(string action, string? prompt = null)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var file = Selection.Take(!(action is "explain" or "fix"), out var problem);
        if (file == null) Say(problem);
        else Ask(new JsonObject { ["kind"] = "code", ["action"] = action, ["prompt"] = prompt, ["files"] = new JsonArray(file) });
    }

    public static ClaudeCodePackage? Loaded()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var id = new Guid(PackageGuid);
        return GetGlobalService(typeof(SVsShell)) is IVsShell shell && ErrorHandler.Succeeded(shell.LoadPackage(ref id, out var package))
            ? package as ClaudeCodePackage
            : null;
    }

    public void FixErrors(IReadOnlyCollection<ErrorRow> seen) =>
        JoinableTaskFactory.RunAsync(async () =>
        {
            var rows = await ErrorList.ReadAsync(() => { }, DisposalToken);
            await JoinableTaskFactory.SwitchToMainThreadAsync(DisposalToken);
            AskErrors("fix", ErrorReport.Picked(ErrorReport.Listed(rows, seen), File.Exists));
        }).FileAndForget("claudeCode/fix");

    public void Ask(JsonObject question)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        Show(ChatWindows.LastUsed, question);
    }

    public void Reopen()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (ChatWindows.TakeClosed() is { } chat) Show(() => chat.Id, editor: chat.Editor);
    }

    private void Show(Func<int> choose, JsonObject? question = null, bool? editor = null) =>
        JoinableTaskFactory.RunAsync(async () =>
        {
            await JoinableTaskFactory.SwitchToMainThreadAsync(DisposalToken);
            ChatWindows.Restore();
            var id = choose();
            ChatWindows.Asked(id);
            var last = ChatWindows.HasTab(id) ? null : ChatWindows.Find(ChatWindows.LastUsed());
            if (!(await ShowToolWindowAsync(typeof(ChatWindow), id, true, DisposalToken) is ChatWindow window)) return;
            await JoinableTaskFactory.SwitchToMainThreadAsync(DisposalToken);
            if (editor ?? last?.InEditorArea == true) window.Move(true);
            window.FocusInput();
            if (question != null) window.Ask(question);
        }).FileAndForget("claudeCode/open");
}
