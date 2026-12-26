using System;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Imaging.Interop;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace ClaudeCode.VisualStudio;

[Guid("4C1D7C7E-0D56-4E0B-8B57-3E7B5B2F6A11")]
public sealed class ChatWindow : ToolWindowPane
{
    private const string TabTitle = "Claude Code";
    private readonly ChatView view;

    public ChatWindow() : base(null)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        Caption = TabTitle;
        BitmapImageMoniker = new ImageMoniker { Guid = new Guid("6A0B4C3E-9D52-4E0A-8C77-2F1D5B7E9A34"), Id = 1 };
        Content = view = new ChatView(Move);
        view.Loaded += (_, _) => ShowPlace();
        view.SizeChanged += (_, _) => ShowPlace();
    }

    public int LastUse => view.LastUse;

    public bool InEditorArea
    {
        get
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return Frame is IVsWindowFrame frame
                && ErrorHandler.Succeeded(frame.GetProperty((int)__VSFPROPID.VSFPROPID_FrameMode, out var mode))
                && Convert.ToInt32(mode) == (int)VSFRAMEMODE.VSFM_MdiChild;
        }
    }

    public void FocusInput() => view.FocusInput();

    private void ShowPlace()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        view.ShowPlace(InEditorArea);
    }

    public void Move(bool editor)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!(Frame is IVsWindowFrame frame) || InEditorArea == editor) return;
        frame.SetProperty((int)__VSFPROPID.VSFPROPID_FrameMode, (int)(editor ? VSFRAMEMODE.VSFM_MdiChild : VSFRAMEMODE.VSFM_Dock));
        frame.Show();
        ShowPlace();
        FocusInput();
    }

    public void Ask(JsonObject message) => view.Ask(message);

    protected override void Dispose(bool disposing)
    {
        if (disposing) view.Dispose();
        base.Dispose(disposing);
    }
}
