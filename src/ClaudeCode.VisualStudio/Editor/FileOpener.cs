using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal sealed class FileOpener
{
    private readonly Func<string?> folder;
    private readonly Action<string> fail;

    public FileOpener(Func<string?> folder, Action<string> fail)
    {
        this.folder = folder;
        this.fail = fail;
    }

    public void Open(string path, int line, int to)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var file = ProjectFiles.Resolve(folder(), path);
        if (file == null)
        {
            fail($"File not found: {path}");
            return;
        }
        try
        {
            VsShellUtilities.OpenDocument(ServiceProvider.GlobalProvider, file, VSConstants.LOGVIEWID_TextView, out _, out _, out _, out var view);
            if (line <= 0 || view == null) return;
            view.SetCaretPos(line - 1, 0);
            if (to >= line && ErrorHandler.Succeeded(view.GetBuffer(out var text)) && ErrorHandler.Succeeded(text.GetLengthOfLine(to - 1, out var length))) view.SetSelection(line - 1, 0, to - 1, length);
            view.CenterLines(line - 1, Math.Max(1, to - line + 1));
        }
        catch (COMException error)
        {
            fail($"Could not open {path}. {error.Message}");
        }
    }

    public void OpenClaudeFile(string? which)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var file = which == "user" ? Path.Combine(SessionStore.DefaultConfigFolder(), "CLAUDE.md")
            : which == "settings" ? Path.Combine(SessionStore.DefaultConfigFolder(), "settings.json")
            : which == "project" && folder() is { } open ? Path.Combine(open, "CLAUDE.md")
            : null;
        if (file == null) return;
        try
        {
            if (!File.Exists(file))
            {
                Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                using (new FileStream(file, FileMode.CreateNew)) { }
                if (which == "settings") File.WriteAllText(file, "{}\n");
            }
            VsShellUtilities.OpenDocument(ServiceProvider.GlobalProvider, file);
        }
        catch (Exception error) when (error is IOException || error is UnauthorizedAccessException || error is COMException)
        {
            fail($"Could not open {file}. {error.Message}");
        }
    }
}
