using System.Drawing;
using System.Text.Json.Nodes;
using Microsoft.VisualStudio.PlatformUI;
using Microsoft.VisualStudio.Shell;

namespace ClaudeCode.VisualStudio;

internal static class ThemeColors
{
    public static Color Background => VSColorTheme.GetThemedColor(EnvironmentColors.ToolWindowBackgroundColorKey);

    public static JsonObject Message()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var background = Background;
        return new JsonObject
        {
            ["kind"] = "theme",
            ["background"] = Hex(background),
            ["text"] = Hex(VSColorTheme.GetThemedColor(EnvironmentColors.ToolWindowTextColorKey)),
            ["link"] = Hex(VSColorTheme.GetThemedColor(EnvironmentColors.PanelHyperlinkColorKey)),
            ["highlight"] = Hex(VSColorTheme.GetThemedColor(CommonDocumentColors.ListItemBorderFocusedColorKey)),
            ["button"] = Hex(VSColorTheme.GetThemedColor(CommonControlsColors.ButtonDefaultColorKey)),
            ["dark"] = background.GetBrightness() < 0.5,
            ["codeFont"] = Fonts.Code,
            ["textFont"] = Fonts.Text,
        };
    }

    private static string Hex(Color color) => $"#{color.R:x2}{color.G:x2}{color.B:x2}";
}
