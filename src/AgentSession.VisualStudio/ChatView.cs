using System;
using System.IO;
using System.Windows.Controls;
using Microsoft.VisualStudio.Shell;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Task = System.Threading.Tasks.Task;

namespace AgentSession.VisualStudio
{
    internal sealed class ChatView : Grid, IDisposable
    {
        private readonly WebView2CompositionControl web = new WebView2CompositionControl();

        public ChatView()
        {
            Children.Add(web);
            ThreadHelper.JoinableTaskFactory.RunAsync(StartAsync).FileAndForget("agentsession/start");
        }

        private async Task StartAsync()
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
            var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AgentSession", "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(null, data);
            await web.EnsureCoreWebView2Async(environment);
            var assets = Path.Combine(Path.GetDirectoryName(typeof(ChatView).Assembly.Location)!, "web");
            web.CoreWebView2.SetVirtualHostNameToFolderMapping("agentsession.invalid", assets, CoreWebView2HostResourceAccessKind.Deny);
            web.CoreWebView2.Navigate("https://agentsession.invalid/index.html");
        }

        public void Dispose() => web.Dispose();
    }
}
