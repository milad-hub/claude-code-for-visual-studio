using System;
using System.IO;
using System.Windows.Threading;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.ComponentModelHost;
using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.Text.Editor;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal sealed class ActiveFile : IVsSelectionEvents, IDisposable
{
    private readonly Action changed;
    private readonly DispatcherTimer timer = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromMilliseconds(200) };
    private readonly IVsMonitorSelection? monitor;
    private readonly uint cookie;
    private ITextView? view;
    private IVsWindowFrame? document;

    public ActiveFile(Action changed)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        this.changed = changed;
        timer.Tick += Tick;
        monitor = Package.GetGlobalService(typeof(SVsShellMonitorSelection)) as IVsMonitorSelection;
        monitor?.AdviseSelectionEvents(this, out cookie);
        Later();
    }

    public (string Path, int From, int To)? Read(out string? text)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        text = null;
        var frame = Frame();
        if (View(frame) is { IsClosed: false } shown && Selection.Document(shown) is { } document)
        {
            if (shown.Selection.IsEmpty || !(Selection.Lines(shown, document) is { } lines)) return (document.FilePath, 0, 0);
            var span = shown.Selection.StreamSelectionSpan.SnapshotSpan;
            if (span.Length <= SharedContext.MaxText) text = span.GetText();
            return (document.FilePath, lines.From, lines.To);
        }
        return
            frame != null
            && ErrorHandler.Succeeded(frame.GetProperty((int)__VSFPROPID.VSFPROPID_pszMkDocument, out var name))
            && name is string path
            && ProjectFiles.OnDrive(path) is { } file
            && File.Exists(file)
            ? (file, 0, 0)
            : ((string, int, int)?)null;
    }

    public void Dispose()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        timer.Stop();
        timer.Tick -= Tick;
        monitor?.UnadviseSelectionEvents(cookie);
        Watch(null);
    }

    public int OnElementValueChanged(uint element, object before, object now)
    {
        if (element == (uint)VSConstants.VSSELELEMID.SEID_DocumentFrame) Later();
        return VSConstants.S_OK;
    }

    public int OnSelectionChanged(
        IVsHierarchy before,
        uint itemBefore,
        IVsMultiItemSelect manyBefore,
        ISelectionContainer containerBefore,
        IVsHierarchy now,
        uint item,
        IVsMultiItemSelect many,
        ISelectionContainer container
    ) => VSConstants.S_OK;

    public int OnCmdUIContextChanged(uint context, int active) => VSConstants.S_OK;

    private void Later()
    {
        if (!timer.IsEnabled) timer.Start();
    }

    private void Tick(object sender, EventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        timer.Stop();
        Watch(View(Frame()));
        changed();
    }

    private void Watch(ITextView? next)
    {
        if (ReferenceEquals(view, next)) return;
        if (view != null) view.Selection.SelectionChanged -= SelectionChanged;
        view = next;
        if (view != null) view.Selection.SelectionChanged += SelectionChanged;
    }

    private void SelectionChanged(object sender, EventArgs e) => Later();

    private IVsWindowFrame? Frame()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var frame =
            monitor != null && ErrorHandler.Succeeded(monitor.GetCurrentElementValue((uint)VSConstants.VSSELELEMID.SEID_DocumentFrame, out var value))
                ? value as IVsWindowFrame
                : null;
        if (frame == null || !IsChat(frame))
            return document = frame;
        return document != null && document.IsVisible() == VSConstants.S_OK ? document : null;
    }

    private static bool IsChat(IVsWindowFrame frame)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return ErrorHandler.Succeeded(frame.GetGuidProperty((int)__VSFPROPID.VSFPROPID_GuidPersistenceSlot, out var slot)) && slot == typeof(ChatWindow).GUID;
    }

    private static ITextView? View(IVsWindowFrame? frame)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return frame != null && VsShellUtilities.GetTextView(frame) is { } shown
            ? (Package.GetGlobalService(typeof(SComponentModel)) as IComponentModel)?.GetService<IVsEditorAdaptersFactoryService>().GetWpfTextView(shown)
            : null;
    }
}
