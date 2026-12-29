using System;
using System.IO;
using System.Text.RegularExpressions;
using Microsoft.VisualStudio.Settings;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Settings;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal static class CodeActions
{
    public const string Context = "5B0A7D53-6C1E-4B0C-9A55-3E8C1F0B7D21";
    public const string Setting = "UserSettingsStoreQuery:" + Collection + "\\" + Property;
    private const string Collection = "ClaudeCodeUnofficial";
    private const string Property = "OwnActions";

    public static OwnActions Own { get; private set; } = new OwnActions();
    public static OwnAdvisers Advisers { get; private set; } = new OwnAdvisers();

    public static void Start(ClaudeCodePackage package)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var suffix = Regex.Match(Path.GetFileName(package.UserLocalDataPath.TrimEnd('\\')), "(?<=_[0-9a-f]{8}).+$").Value;
        var data = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        Own = new OwnActions(Path.Combine(data, "ClaudeCodeUnofficial", $"own-actions{suffix}.json"));
        Advisers = new OwnAdvisers(Path.Combine(data, "ClaudeCodeUnofficial", $"own-advisers{suffix}.json"));
        var settings = new ShellSettingsManager(package).GetWritableSettingsStore(SettingsScope.UserSettings);
        void Remember()
        {
            settings.CreateCollection(Collection);
            settings.SetBoolean(Collection, Property, Own.ForMenu().Count > 0);
        }
        Remember();
        Own.Saved += (_, _) => package.JoinableTaskFactory.RunAsync(async () =>
        {
            await package.JoinableTaskFactory.SwitchToMainThreadAsync(package.DisposalToken);
            Remember();
        }).FileAndForget("claudeCode/actions");
    }
}
