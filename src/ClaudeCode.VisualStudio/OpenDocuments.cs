using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio
{
    internal static class OpenDocuments
    {
        public static async Task<string?> SaveAsync(Func<string, bool> wanted, CancellationToken cancel)
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
            return Save(wanted);
        }

        public static string? Save(Func<string, bool> wanted)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!(Package.GetGlobalService(typeof(SVsRunningDocumentTable)) is IVsRunningDocumentTable table) || !(table is IVsRunningDocumentTable4 documents)) return null;
            foreach (var document in Open(table))
            {
                if ((documents.GetDocumentFlags(document) & (uint)_VSRDTFLAGS4.RDT_PendingInitialization) != 0) continue;
                var path = documents.GetDocumentMoniker(document);
                if (!wanted(path) || !(documents.GetDocumentData(document) is IVsPersistDocData data) || !IsDirty(data)) continue;
                var name = Path.GetFileName(path);
                if (SaveHook.IsUntitled(path)) return $"{name} has never been saved in Visual Studio.";
                if (File.Exists(path) && new FileInfo(path).IsReadOnly) return $"{name} has unsaved changes in Visual Studio and is read-only.";
                var saved = Saved(table, document);
                if (!saved || IsDirty(data)) return $"{name} has unsaved changes in Visual Studio and could not be saved.";
            }
            return null;
        }

        public static bool IsUnsaved(string path)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!(Package.GetGlobalService(typeof(SVsRunningDocumentTable)) is IVsRunningDocumentTable4 documents) || !documents.IsMonikerValid(path)) return false;
            var document = documents.GetDocumentCookie(path);
            return (documents.GetDocumentFlags(document) & (uint)_VSRDTFLAGS4.RDT_PendingInitialization) == 0 && documents.GetDocumentData(document) is IVsPersistDocData data && IsDirty(data);
        }

        private static List<uint> Open(IVsRunningDocumentTable table)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            var open = new List<uint>();
            var next = new uint[1];
            ErrorHandler.ThrowOnFailure(table.GetRunningDocumentsEnum(out var all));
            while (all.Next(1, next, out var count) == VSConstants.S_OK && count == 1) open.Add(next[0]);
            return open;
        }

        private static bool Saved(IVsRunningDocumentTable table, uint document)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            try
            {
                return ErrorHandler.Succeeded(table.SaveDocuments((uint)__VSRDTSAVEOPTIONS.RDTSAVEOPT_SaveIfDirty, null, VSConstants.VSITEMID_NIL, document));
            }
            catch (Exception error) when (error is COMException || error is IOException || error is UnauthorizedAccessException)
            {
                return false;
            }
        }

        private static bool IsDirty(IVsPersistDocData data)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return ErrorHandler.Succeeded(data.IsDocDataDirty(out var dirty)) && dirty != 0;
        }
    }
}
