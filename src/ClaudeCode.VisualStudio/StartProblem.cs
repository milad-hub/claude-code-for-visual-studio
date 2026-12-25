using System;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Documents;
using Microsoft.VisualStudio.PlatformUI;
using Microsoft.VisualStudio.Shell;
using Microsoft.Web.WebView2.Core;

namespace ClaudeCode.VisualStudio
{
    internal sealed class StartProblem : Border
    {
        private const string Download = "https://developer.microsoft.com/microsoft-edge/webview2/";
        private const int OtherSettings = unchecked((int)0x8007139F);
        private readonly Button retry;
        private readonly TextBlock heading;

        private StartProblem(string what, string advice, bool download, Action again, Action<string> open)
        {
            SetResourceReference(BackgroundProperty, EnvironmentColors.ToolWindowBackgroundBrushKey);
            heading = Line(what);
            heading.FontWeight = FontWeights.SemiBold;
            AutomationProperties.SetLiveSetting(heading, AutomationLiveSetting.Assertive);
            AutomationProperties.SetName(heading, what + " " + advice);
            retry = new Button { Content = "Retry", MinWidth = 88, Padding = new Thickness(12, 4, 12, 4), HorizontalAlignment = HorizontalAlignment.Left };
            retry.SetResourceReference(StyleProperty, VsResourceKeys.ButtonStyleKey);
            AutomationProperties.SetHelpText(retry, what + " " + advice);
            retry.Click += (_, _) => again();
            var lines = new StackPanel { MaxWidth = 420, Margin = new Thickness(16), VerticalAlignment = VerticalAlignment.Center };
            lines.Children.Add(heading);
            lines.Children.Add(Line(advice));
            if (download)
            {
                var link = new Hyperlink(new Run("Download WebView2 from Microsoft"));
                link.SetResourceReference(TextElement.ForegroundProperty, EnvironmentColors.PanelHyperlinkBrushKey);
                link.Click += (_, _) => open(Download);
                var place = Line("");
                place.Inlines.Add(link);
                lines.Children.Add(place);
            }
            lines.Children.Add(retry);
            Child = new ScrollViewer { VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Focusable = false, Content = lines };
            Loaded += (_, _) => UIElementAutomationPeer.CreatePeerForElement(heading)?.RaiseAutomationEvent(AutomationEvents.LiveRegionChanged);
        }

        public static StartProblem From(Exception error, Action again, Action<string> open) =>
            error is WebView2RuntimeNotFoundException
                ? new StartProblem("The chat needs Microsoft Edge WebView2, and it was not found.", "Install it, then choose Retry.", true, again, open)
            : error.HResult == OtherSettings
                ? new StartProblem("Another Visual Studio uses the chat with other settings.", "This can happen when only one of them runs as administrator. Close the other Visual Studio, then choose Retry.", false, again, open)
                : new StartProblem("The chat could not start.", error.Message.Trim() + " Choose Retry. If that does not help, restart Visual Studio.", false, again, open);

        public static StartProblem Stopped(Action again, Action<string> open) =>
            new StartProblem("The browser part of the chat stopped.", "Choose Retry to open it again. Your sessions are kept.", false, again, open);

        public void FocusRetry()
        {
            if (retry.IsLoaded) retry.Focus();
            else retry.Loaded += (_, _) => retry.Focus();
        }

        private static TextBlock Line(string text)
        {
            var line = new TextBlock { Text = text, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 10) };
            line.SetResourceReference(TextBlock.ForegroundProperty, EnvironmentColors.ToolWindowTextBrushKey);
            return line;
        }
    }
}
