using System;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using System.Windows;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Imaging.Interop;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

[Guid("4C1D7C7E-0D56-4E0B-8B57-3E7B5B2F6A11")]
public sealed class ChatWindow : ToolWindowPane
{
    private readonly ChatView view;

    public ChatWindow() : base(null)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        Caption = ChatTab.Name;
        BitmapImageMoniker = new ImageMoniker { Guid = new Guid("6A0B4C3E-9D52-4E0A-8C77-2F1D5B7E9A34"), Id = 1 };
        Content = view = new ChatView(this);
        view.Loaded += (_, _) => ShowPlace();
        view.SizeChanged += (_, _) => ShowPlace();
    }

    public int LastUse => view.LastUse;
    public bool Started => view.Started;
    public string Session => view.Session;
    public string? Home => view.Home;
    public string? Folder => view.Folder;
    public string State => view.State;

    public int Number
    {
        get
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return Frame is IVsWindowFrame frame && ErrorHandler.Succeeded(frame.GetProperty((int)__VSFPROPID.VSFPROPID_MultiInstanceToolNum, out var number))
                ? Convert.ToInt32(number)
                : 0;
        }
    }

    public bool InEditorArea
    {
        get
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return Mode == VSFRAMEMODE.VSFM_MdiChild;
        }
    }

    private VSFRAMEMODE? Mode
    {
        get
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return Frame is IVsWindowFrame frame && ErrorHandler.Succeeded(frame.GetProperty((int)__VSFPROPID.VSFPROPID_FrameMode, out var mode))
                ? (VSFRAMEMODE)Convert.ToInt32(mode)
                : null;
        }
    }

    public void ShowState(bool several, string state)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var caption = ChatTab.Caption(state, view.Title, several);
        if (caption != Caption) Caption = caption;
        (Frame as IVsWindowFrame)?.SetProperty((int)__VSFPROPID5.VSFPROPID_OverrideToolTip, ChatTab.Tip(state, view.Title));
    }

    public void ShowChats(JsonObject message) => view.ShowChats(message);

    public void FocusInput() => view.FocusInput();

    public void ComeForward()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (Application.Current?.MainWindow is not { } main) return;
        if (main.WindowState == WindowState.Minimized) Taskbar.Restore(main);
        main.Activate();
        (Frame as IVsWindowFrame)?.Show();
        FocusInput();
    }

    private void ShowPlace()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        view.ShowPlace(InEditorArea, Mode == VSFRAMEMODE.VSFM_Dock);
    }

    public void Move(bool editor)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!(Frame is IVsWindowFrame frame) || InEditorArea == editor) return;
        Put(frame, editor);
        frame.Show();
        ShowPlace();
        FocusInput();
    }

    public void Reveal(bool editor)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!(Frame is IVsWindowFrame frame) || frame.IsVisible() == VSConstants.S_OK) return;
        if (InEditorArea != editor) Put(frame, editor);
        frame.ShowNoActivate();
    }

    private static void Put(IVsWindowFrame frame, bool editor)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        frame.SetProperty((int)__VSFPROPID.VSFPROPID_FrameMode, (int)(editor ? VSFRAMEMODE.VSFM_MdiChild : VSFRAMEMODE.VSFM_Dock));
    }

    public void Ask(JsonObject message) => view.Ask(message);

    protected override void Dispose(bool disposing)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (disposing)
        {
            ChatWindows.Closed(this);
            view.Dispose();
        }
        base.Dispose(disposing);
    }
}
