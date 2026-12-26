using System;
using System.ComponentModel.Design;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using System.Threading;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Task = System.Threading.Tasks.Task;

namespace ClaudeCode.VisualStudio;

[PackageRegistration(UseManagedResourcesOnly = true, AllowsBackgroundLoading = true)]
[InstalledProductRegistration("#110", "#112", "0.2.0")]
[ProvideBindingPath]
[ProvideMenuResource("Menus.ctmenu", 1)]
[ProvideToolWindow(typeof(ChatWindow), Style = VsDockStyle.Tabbed, Window = "3ae79031-e1bc-11d0-8f78-00a0c9110057", MultiInstances = true)]
[Guid(PackageGuid)]
public sealed class ClaudeCodePackage : AsyncPackage
{
    public const string PackageGuid = "8E2F3F7A-5C43-4D0B-9C57-0E9A4D5B1C21";
    private const int MaxChats = 20;
    private static readonly Guid Commands = new Guid("D1B6A7C2-2F0E-4E55-8E0E-6B5B0B7C3A42");

    protected override async Task InitializeAsync(CancellationToken cancellationToken, IProgress<ServiceProgressData> progress)
    {
        await JoinableTaskFactory.SwitchToMainThreadAsync(cancellationToken);
        if (!(await GetServiceAsync(typeof(IMenuCommandService)) is OleMenuCommandService menu)) return;
        menu.AddCommand(new MenuCommand((_, _) => Show(0), new CommandID(Commands, 0x0100)));
        menu.AddCommand(new MenuCommand((_, _) => Show(FreeId()), new CommandID(Commands, 0x0101)));
        AddCodeCommand(menu, 0x0110, "add");
        AddCodeCommand(menu, 0x0111, "explain");
        AddCodeCommand(menu, 0x0112, "fix");
        AddErrorCommand(menu, 0x0120, "fix");
        AddErrorCommand(menu, 0x0121, "add");
    }

    private void AddErrorCommand(OleMenuCommandService menu, int id, string action)
    {
        var command = new OleMenuCommand((_, _) =>
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            SendErrors(action);
        }, new CommandID(Commands, id));
        command.BeforeQueryStatus += (_, _) =>
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            command.Visible = command.Enabled = ErrorList.HasSelection;
        };
        menu.AddCommand(command);
    }

    private void SendErrors(string action)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!ErrorList.HasSelection) return;
        var picked = ErrorList.Picked();
        picked["kind"] = "errors";
        picked["action"] = action;
        Ask(picked);
    }

    private void AddCodeCommand(OleMenuCommandService menu, int id, string action)
    {
        var command = new OleMenuCommand((_, _) =>
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            SendCode(action);
        }, new CommandID(Commands, id));
        command.BeforeQueryStatus += (_, _) =>
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            command.Visible = command.Enabled = Selection.Available;
        };
        menu.AddCommand(command);
    }

    private void SendCode(string action)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var file = Selection.Take(action == "add", out var problem);
        if (file == null) (GetService(typeof(SVsStatusbar)) as IVsStatusbar)?.SetText(problem);
        else Ask(new JsonObject { ["kind"] = "code", ["action"] = action, ["files"] = new JsonArray(file) });
    }

    public void Ask(JsonObject question)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        Show(LastUsed(), question);
    }

    private int LastUsed() =>
        Enumerable
            .Range(0, MaxChats)
            .Select(id => (Id: id, Window: FindToolWindow(typeof(ChatWindow), id, false) as ChatWindow))
            .Where(chat => chat.Window != null)
            .OrderByDescending(chat => chat.Window!.LastUse)
            .Select(chat => chat.Id)
            .FirstOrDefault();

    private int FreeId() =>
        Enumerable.Range(0, MaxChats - 1).Where(id => FindToolWindow(typeof(ChatWindow), id, false) == null).DefaultIfEmpty(MaxChats - 1).First();

    private void Show(int id, JsonObject? question = null) =>
        JoinableTaskFactory.RunAsync(async () =>
        {
            await JoinableTaskFactory.SwitchToMainThreadAsync(DisposalToken);
            var last = FindToolWindow(typeof(ChatWindow), id, false) == null ? FindToolWindow(typeof(ChatWindow), LastUsed(), false) as ChatWindow : null;
            if (!(await ShowToolWindowAsync(typeof(ChatWindow), id, true, DisposalToken) is ChatWindow window)) return;
            await JoinableTaskFactory.SwitchToMainThreadAsync(DisposalToken);
            if (last?.InEditorArea == true) window.Move(true);
            window.FocusInput();
            if (question != null) window.Ask(question);
        }).FileAndForget("claudeCode/open");
}
