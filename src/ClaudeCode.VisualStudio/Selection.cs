using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.ComponentModelHost;
using Microsoft.VisualStudio.Editor;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Text;
using Microsoft.VisualStudio.Text.Editor;
using Microsoft.VisualStudio.TextManager.Interop;

namespace ClaudeCode.VisualStudio
{
    internal static class Selection
    {
        public static bool Available
        {
            get
            {
                ThreadHelper.ThrowIfNotOnUIThread();
                return Document(View()) != null;
            }
        }

        public static JsonObject? Take(bool wholeFile, out string? problem)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            var view = View();
            if (view == null || !(Document(view) is { } document))
            {
                problem = "Claude Code: only code of a file on disk can go to the chat.";
                return null;
            }
            if (!Saved(document))
            {
                problem = $"Claude Code: {Path.GetFileName(document.FilePath)} was not saved, so it did not go to the chat.";
                return null;
            }
            problem = null;
            var file = new JsonObject { ["name"] = Path.GetFileName(document.FilePath), ["path"] = document.FilePath };
            var span = view.Selection.StreamSelectionSpan;
            if (wholeFile && view.Selection.IsEmpty || !(Line(view, document, span.Start.Position) is { } first) || !(Line(view, document, span.End.Position) is { } last)) return file;
            var from = first.Line.LineNumber + 1;
            var to = last.Line.LineNumber + 1;
            file["from"] = from;
            file["to"] = to > from && last.Column == 0 ? to - 1 : to;
            return file;
        }

        private static (ITextSnapshotLine Line, int Column)? Line(ITextView view, ITextDocument document, SnapshotPoint point)
        {
            if (!(view.BufferGraph.MapDownToBuffer(point, PointTrackingMode.Positive, document.TextBuffer, PositionAffinity.Successor) is { } mapped)) return null;
            var line = mapped.GetContainingLine();
            return (line, mapped.Position - line.Start.Position);
        }

        private static bool Saved(ITextDocument document)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!document.IsDirty) return true;
            try
            {
                VsShellUtilities.SaveFileIfDirty(ServiceProvider.GlobalProvider, document.FilePath);
            }
            catch (Exception error) when (error is COMException || error is IOException || error is UnauthorizedAccessException)
            {
                return false;
            }
            return !document.IsDirty;
        }

        private static ITextView? View()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!(Package.GetGlobalService(typeof(SVsTextManager)) is IVsTextManager texts) || ErrorHandler.Failed(texts.GetActiveView(0, null, out var view)) || view == null) return null;
            return (Package.GetGlobalService(typeof(SComponentModel)) as IComponentModel)?.GetService<IVsEditorAdaptersFactoryService>().GetWpfTextView(view);
        }

        private static ITextDocument? Document(ITextView? view) =>
            view != null && view.TextDataModel.DocumentBuffer.Properties.TryGetProperty(typeof(ITextDocument), out ITextDocument document) && File.Exists(document.FilePath) ? document : null;
    }
}
