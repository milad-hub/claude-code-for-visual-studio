using System;
using System.Linq;
using Microsoft.VisualStudio.Settings;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Settings;

namespace ClaudeCode.VisualStudio;

internal static class TextSize
{
    private const string Collection = "ClaudeCodeUnofficial";
    private const string Property = "TextSize";
    private const int Normal = 100;
    private static readonly int[] Percents = { 80, 90, Normal, 110, 125, 150, 175, 200 };
    private static WritableSettingsStore? settings;
    private static int percent = Normal;

    public static event EventHandler? Changed;

    public static double Factor => percent / 100d;

    public static void Start(ClaudeCodePackage package)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        settings = new ShellSettingsManager(package).GetWritableSettingsStore(SettingsScope.UserSettings);
        var kept = settings.GetInt32(Collection, Property, Normal);
        if (Percents.Contains(kept)) percent = kept;
    }

    public static void Step(int direction)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var next =
            direction == 0 ? Normal
            : direction > 0 ? Percents.FirstOrDefault(size => size > percent)
            : Percents.LastOrDefault(size => size < percent);
        if (next == 0 || next == percent) return;
        percent = next;
        settings?.CreateCollection(Collection);
        settings?.SetInt32(Collection, Property, percent);
        Changed?.Invoke(null, EventArgs.Empty);
    }
}
