using System.Text.Json.Nodes;
using ClaudeCode.Core;
using EnvDTE;
using EnvDTE80;
using Microsoft.VisualStudio.Shell;

namespace ClaudeCode.VisualStudio;

internal static class OutputText
{
    private const int LastLines = 200;

    public static bool Available
    {
        get
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return Package.GetGlobalService(typeof(DTE)) is DTE studio && studio.ActiveWindow?.ObjectKind == Constants.vsWindowKindOutput;
        }
    }

    public static JsonObject? Take()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!(Package.GetGlobalService(typeof(DTE)) is DTE2 studio) || !(studio.ToolWindows.OutputWindow.ActivePane is { } pane)) return null;
        var selected = pane.TextDocument.Selection.Text;
        var start = pane.TextDocument.EndPoint.CreateEditPoint();
        start.LineUp(LastLines);
        start.StartOfLine();
        var picked = !string.IsNullOrWhiteSpace(selected);
        var (text, cut) = OutputTail.Of(picked ? selected : start.GetText(pane.TextDocument.EndPoint));
        if (text.Length == 0) return null;
        return new JsonObject { ["kind"] = "output", ["pane"] = pane.Name, ["text"] = text, ["cut"] = cut || !picked && !start.AtStartOfDocument };
    }
}
