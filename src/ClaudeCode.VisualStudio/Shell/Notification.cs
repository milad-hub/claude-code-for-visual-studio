using System;
using System.Runtime.InteropServices;
using System.Windows;
using ClaudeCode.Core;
using Windows.Data.Xml.Dom;
using Windows.UI.Notifications;

namespace ClaudeCode.VisualStudio;

internal sealed class Notification : IDisposable
{
    private const string Group = "claude-code";
    private readonly string tag = Guid.NewGuid().ToString("N").Substring(0, 16);
    private readonly Action clicked;
    private ToastNotification? shown;
    private Window? watched;

    public Notification(Action clicked) => this.clicked = clicked;

    public void Show(string why, string title)
    {
        if (AppId() is not { } app || ChatTab.Notice(why, title) is not { } text) return;
        var content = new XmlDocument();
        content.LoadXml(text);
        var toast = new ToastNotification(content) { Tag = tag, Group = Group, ExpirationTime = DateTimeOffset.Now.AddHours(8) };
        toast.Activated += (_, _) => clicked();
        try
        {
            ToastNotificationManager.CreateToastNotifier(app).Show(toast);
        }
        catch (Exception error) when (error.HResult < 0)
        {
            return;
        }
        shown = toast;
        if (watched != null || Application.Current?.MainWindow is not { } window) return;
        watched = window;
        window.Activated += InFront;
    }

    public void Hide()
    {
        if (watched != null) watched.Activated -= InFront;
        watched = null;
        if (shown == null) return;
        shown = null;
        try
        {
            ToastNotificationManager.History.Remove(tag, Group, AppId());
        }
        catch (Exception error) when (error.HResult < 0)
        {
        }
    }

    public void Dispose() => Hide();

    private void InFront(object sender, EventArgs e) => Hide();

    private static string? AppId() => GetCurrentProcessExplicitAppUserModelID(out var id) == 0 ? id : null;

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("shell32.dll")]
    private static extern int GetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] out string id);
}
