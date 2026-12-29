using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.ComponentModelHost;
using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using Microsoft.VisualStudio.Text;
using Microsoft.VisualStudio.TextManager.Interop;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal sealed class DiffWindows : IDisposable
{
    private readonly string folder = Path.Combine(Path.GetTempPath(), "ClaudeCodeUnofficial", Guid.NewGuid().ToString("N"));
    private readonly Dictionary<string, Window> open = new Dictionary<string, Window>();

    public Action<string, string>? Edited { get; set; }

    public bool Activate(string key)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return open.TryGetValue(key, out var shown) && ErrorHandler.Succeeded(shown.Frame.Show());
    }

    public void Follow(string key, FileChange change)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!open.TryGetValue(key, out var shown) || shown.Changed) return;
        if (!shown.Follow(change)) Show(key, change, true);
    }

    public (FileChange Shown, string Text)? Typed(string key) =>
        open.TryGetValue(key, out var shown) && shown.Changed ? (shown.Change, shown.Text) : ((FileChange, string)?)null;

    public void Show(string key, FileChange change, bool proposed, bool turn = false)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        Close(key);
        if (!(Package.GetGlobalService(typeof(SVsDifferenceService)) is IVsDifferenceService service)) return;
        var own = Path.Combine(folder, Guid.NewGuid().ToString("N"));
        var name = Path.GetFileName(change.Path);
        IVsWindowFrame? frame = null;
        var right = change.Path;
        try
        {
            var signed = HasSignature(change.Path);
            var left = Save(Path.Combine(own, "before"), name, change.Before, signed, true);
            if (change.After != null) right = Save(Path.Combine(own, "after"), name, change.After, signed, !proposed || !change.Editable);
            var (what, before, after) = Titles(proposed, turn, change.After != null);
            var state = __VSNEWDOCUMENTSTATE.NDS_Provisional | (proposed ? __VSNEWDOCUMENTSTATE.NDS_NoActivate : 0);
            using (new NewDocumentStateScope(state, VSConstants.NewDocumentStateReason.Navigation))
                frame = service.OpenComparisonWindow2(left, right, $"{name} ({what})", change.Path, before, after, null, null, 0);
        }
        finally
        {
            if (frame == null) Delete(own);
        }
        if (frame != null) open[key] = new Window(this, key, frame, own, change, proposed && change.Editable ? Data(right) : null);
    }

    public void ShowPlan(string key, FileChange plan)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        Close(key);
        var own = Path.Combine(folder, Guid.NewGuid().ToString("N"));
        IVsWindowFrame? frame = null;
        try
        {
            var file = Save(Path.Combine(own, "after"), plan.Path, plan.After!, false, false);
            using (new NewDocumentStateScope(__VSNEWDOCUMENTSTATE.NDS_Provisional, VSConstants.NewDocumentStateReason.Navigation))
                VsShellUtilities.OpenDocument(ServiceProvider.GlobalProvider, file, VSConstants.LOGVIEWID_Primary, out _, out _, out frame);
            KeepOutOfLists(file);
            open[key] = new Window(this, key, frame, own, plan, Data(file));
        }
        finally
        {
            if (frame == null) Delete(own);
        }
    }

    private static void KeepOutOfLists(string file)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var table = Package.GetGlobalService(typeof(SVsRunningDocumentTable)) as IVsRunningDocumentTable;
        if (!(table is IVsRunningDocumentTable4 documents)) return;
        const _VSRDTFLAGS flags = _VSRDTFLAGS.RDT_DontAddToMRU | _VSRDTFLAGS.RDT_DontAutoOpen;
        ErrorHandler.ThrowOnFailure(table.ModifyDocumentFlags(documents.GetDocumentCookie(file), (uint)flags, 1));
    }

    private static ITextBuffer? BufferOf(IVsWindowFrame frame, IVsPersistDocData2 data)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (ErrorHandler.Succeeded(frame.GetProperty((int)__VSFPROPID.VSFPROPID_DocView, out var view)) && view is IVsDifferenceCodeWindow difference)
            return difference.DifferenceViewer.DifferenceBuffer.RightBuffer;
        var components = Package.GetGlobalService(typeof(SComponentModel)) as IComponentModel;
        return data is IVsTextBuffer text ? components?.GetService<IVsEditorAdaptersFactoryService>().GetDocumentBuffer(text) : null;
    }

    private static (string What, string Before, string After) Titles(bool proposed, bool turn, bool saved)
    {
        if (proposed) return ("proposed", "Now", "Proposed");
        return turn ? ("changes of a reply", "Before this reply", saved ? "After this reply" : "Now") : ("session changes", "Before this session", "Now");
    }

    public void Close(string key)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!open.TryGetValue(key, out var shown)) return;
        open.Remove(key);
        shown.Leave();
        shown.Frame.CloseFrame((uint)__FRAMECLOSE.FRAMECLOSE_NoSave);
        Delete(shown.Folder);
    }

    public void ClosePreviews()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        foreach (var key in open.Keys.Where(k => k.StartsWith("edit:", StringComparison.Ordinal)).ToList()) Close(key);
    }

    public void Dispose()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        foreach (var key in open.Keys.ToList()) Close(key);
        Delete(folder);
    }

    private static string Save(string folder, string name, string text, bool signed, bool readOnly)
    {
        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, name);
        File.WriteAllText(file, text, new UTF8Encoding(signed));
        if (readOnly) File.SetAttributes(file, FileAttributes.ReadOnly);
        return file;
    }

    private static IVsPersistDocData2? Data(string file)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return Package.GetGlobalService(typeof(SVsRunningDocumentTable)) is IVsRunningDocumentTable4 documents && documents.IsMonikerValid(file)
            ? documents.GetDocumentData(documents.GetDocumentCookie(file)) as IVsPersistDocData2
            : null;
    }

    private static bool HasSignature(string file)
    {
        if (!File.Exists(file)) return false;
        using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            return stream.ReadByte() == 0xEF && stream.ReadByte() == 0xBB && stream.ReadByte() == 0xBF;
    }

    private static void Delete(string folder)
    {
        try
        {
            if (!Directory.Exists(folder)) return;
            foreach (var file in Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories)) File.SetAttributes(file, FileAttributes.Normal);
            Directory.Delete(folder, true);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
        }
    }

    private sealed class Window : IVsWindowFrameNotify, IVsWindowFrameNotify2
    {
        private readonly DiffWindows owner;
        private readonly string key;
        private readonly IVsPersistDocData2? data;
        private readonly ITextBuffer? buffer;
        private string first = "";
        private readonly uint cookie;

        public Window(DiffWindows owner, string key, IVsWindowFrame frame, string folder, FileChange change, IVsPersistDocData2? data)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            this.owner = owner;
            this.key = key;
            Frame = frame;
            Folder = folder;
            Change = change;
            this.data = data;
            if (data == null)
                return;
            buffer = BufferOf(frame, data);
            if (buffer == null)
                return;
            first = Text;
            buffer.Changed += TextChanged;
            buffer.PostChanged += NothingToSave;
            if (frame is IVsWindowFrame2 notifies) notifies.Advise(this, out cookie);
        }

        public IVsWindowFrame Frame { get; }
        public string Folder { get; }
        public FileChange Change { get; private set; }
        public bool Changed { get; private set; }
        public string Text => buffer!.CurrentSnapshot.GetText();

        public bool Follow(FileChange change)
        {
            if (buffer == null || change.After == null || change.Before != Change.Before) return false;
            var (now, next) = (Text, change.After);
            var most = Math.Min(now.Length, next.Length);
            var start = 0;
            while (start < most && now[start] == next[start]) start++;
            var end = 0;
            while (end < most - start && now[now.Length - 1 - end] == next[next.Length - 1 - end]) end++;
            Change = change;
            first = next;
            buffer.Replace(new Span(start, now.Length - start - end), next.Substring(start, next.Length - start - end));
            return Text == next;
        }

        public void Leave()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (buffer == null) return;
            buffer.Changed -= TextChanged;
            buffer.PostChanged -= NothingToSave;
            if (cookie != 0 && Frame is IVsWindowFrame2 notifies) notifies.Unadvise(cookie);
        }

        public int OnClose(ref uint options)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!owner.open.TryGetValue(key, out var shown) || shown != this) return VSConstants.S_OK;
            owner.open.Remove(key);
            Leave();
            if (Changed) owner.Edited?.Invoke(key, "closed");
            return VSConstants.S_OK;
        }

        public int OnShow(int show) => VSConstants.S_OK;
        public int OnMove() => VSConstants.S_OK;
        public int OnSize() => VSConstants.S_OK;
        public int OnDockableChange(int dockable) => VSConstants.S_OK;

        private void NothingToSave(object sender, EventArgs e)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            data!.SetDocDataDirty(0);
        }

        private void TextChanged(object sender, TextContentChangedEventArgs e)
        {
            var changed = e.After.Length != first.Length || e.After.GetText() != first;
            if (changed == Changed) return;
            Changed = changed;
            owner.Edited?.Invoke(key, changed ? "changed" : "same");
        }
    }
}
