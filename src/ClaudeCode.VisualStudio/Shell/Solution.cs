using System.IO;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace ClaudeCode.VisualStudio;

internal static class Solution
{
    public static string? Name()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return Package.GetGlobalService(typeof(SVsSolution)) is IVsSolution solution ? Path.GetFileNameWithoutExtension(Builder.SolutionFile(solution)) : null;
    }

    public static string? Folder()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!(Package.GetGlobalService(typeof(SVsSolution)) is IVsSolution solution))
            return null;
        return ErrorHandler.Succeeded(solution.GetSolutionInfo(out var folder, out _, out _)) && Directory.Exists(folder)
            ? Path.GetFullPath(folder).TrimEnd('\\')
            : null;
    }
}
