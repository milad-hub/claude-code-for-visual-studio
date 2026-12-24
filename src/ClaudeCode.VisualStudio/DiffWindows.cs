using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio
{
    internal sealed class DiffWindows : IDisposable
    {
        private readonly string folder = Path.Combine(Path.GetTempPath(), "ClaudeCodeUnofficial", Guid.NewGuid().ToString("N"));
        private readonly Dictionary<string, (IVsWindowFrame Frame, string Folder)> open = new Dictionary<string, (IVsWindowFrame, string)>();

        public void Show(string key, FileChange change, bool proposed)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            Close(key);
            if (!(Package.GetGlobalService(typeof(SVsDifferenceService)) is IVsDifferenceService service)) return;
            var own = Path.Combine(folder, Guid.NewGuid().ToString("N"));
            var name = Path.GetFileName(change.Path);
            IVsWindowFrame? frame = null;
            try
            {
                var signed = HasSignature(change.Path);
                var left = Save(Path.Combine(own, "before"), name, change.Before, signed);
                var right = change.After == null ? change.Path : Save(Path.Combine(own, "after"), name, change.After, signed);
                var state = __VSNEWDOCUMENTSTATE.NDS_Provisional | (proposed ? __VSNEWDOCUMENTSTATE.NDS_NoActivate : 0);
                using (new NewDocumentStateScope(state, VSConstants.NewDocumentStateReason.Navigation))
                    frame = service.OpenComparisonWindow2(left, right, proposed ? $"{name} (proposed)" : $"{name} (session changes)", change.Path, proposed ? "Now" : "Before this session", proposed ? "Proposed" : "Now", null, null, 0);
            }
            finally
            {
                if (frame == null) Delete(own);
            }
            if (frame != null) open[key] = (frame, own);
        }

        public void Close(string key)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (!open.TryGetValue(key, out var shown)) return;
            open.Remove(key);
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

        private static string Save(string folder, string name, string text, bool signed)
        {
            Directory.CreateDirectory(folder);
            var file = Path.Combine(folder, name);
            File.WriteAllText(file, text, new UTF8Encoding(signed));
            File.SetAttributes(file, FileAttributes.ReadOnly);
            return file;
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
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
            {
            }
        }
    }
}
