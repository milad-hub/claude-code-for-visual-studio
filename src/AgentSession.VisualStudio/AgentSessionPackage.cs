using System;
using System.ComponentModel.Design;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.VisualStudio.Shell;
using Task = System.Threading.Tasks.Task;

namespace AgentSession.VisualStudio
{
    [PackageRegistration(UseManagedResourcesOnly = true, AllowsBackgroundLoading = true)]
    [InstalledProductRegistration("#110", "#112", "0.1.0")]
    [ProvideMenuResource("Menus.ctmenu", 1)]
    [ProvideToolWindow(typeof(ChatWindow), Style = VsDockStyle.Tabbed, Window = "3ae79031-e1bc-11d0-8f78-00a0c9110057")]
    [Guid(PackageGuid)]
    public sealed class AgentSessionPackage : AsyncPackage
    {
        public const string PackageGuid = "8E2F3F7A-5C43-4D0B-9C57-0E9A4D5B1C21";
        private static readonly Guid Commands = new Guid("D1B6A7C2-2F0E-4E55-8E0E-6B5B0B7C3A42");

        protected override async Task InitializeAsync(CancellationToken cancellationToken, IProgress<ServiceProgressData> progress)
        {
            await JoinableTaskFactory.SwitchToMainThreadAsync(cancellationToken);
            if (await GetServiceAsync(typeof(IMenuCommandService)) is OleMenuCommandService menu)
                menu.AddCommand(new MenuCommand(OpenChat, new CommandID(Commands, 0x0100)));
        }

        private void OpenChat(object sender, EventArgs e) =>
            JoinableTaskFactory.RunAsync(() => ShowToolWindowAsync(typeof(ChatWindow), 0, true, DisposalToken)).FileAndForget("agentsession/open");
    }
}
