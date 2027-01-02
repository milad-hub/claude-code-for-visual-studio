using System;
using System.Windows;
using System.Windows.Media;
using Microsoft.VisualStudio.ComponentModelHost;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Text.Classification;

namespace ClaudeCode.VisualStudio;

internal static class Fonts
{
    private static IClassificationFormatMap? editor;
    private static string code = "";

    public static event EventHandler? Changed;

    public static string Text => Name(Application.Current?.TryFindResource(VsFonts.EnvironmentFontFamilyKey) as FontFamily);

    public static string Code
    {
        get
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (editor != null) return code;
            var components = Package.GetGlobalService(typeof(SComponentModel)) as IComponentModel;
            editor = components?.GetService<IClassificationFormatMapService>().GetClassificationFormatMap("text");
            if (editor == null) return "";
            editor.ClassificationFormatMappingChanged += EditorChanged;
            return code = Name(editor.DefaultTextProperties.Typeface.FontFamily);
        }
    }

    private static void EditorChanged(object sender, EventArgs e)
    {
        var next = Name(editor!.DefaultTextProperties.Typeface.FontFamily);
        if (next == code) return;
        code = next;
        Changed?.Invoke(null, EventArgs.Empty);
    }

    private static string Name(FontFamily? family) => family?.Source.Split(',')[0].Trim() ?? "";
}
