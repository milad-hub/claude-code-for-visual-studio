using EnvDTE;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace ClaudeCode.VisualStudio;

internal static class StudioVersion
{
    public static string Text()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var edition = (Package.GetGlobalService(typeof(DTE)) as DTE)?.Edition;
        object? version = null;
        var shell = Package.GetGlobalService(typeof(SVsShell)) as IVsShell;
        var known = shell != null && ErrorHandler.Succeeded(shell.GetProperty((int)__VSSPROPID5.VSSPROPID_ReleaseVersion, out version));
        return $"{edition} {(known ? version : null)}".Trim();
    }
}
