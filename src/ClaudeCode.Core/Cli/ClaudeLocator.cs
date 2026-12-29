using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace ClaudeCode.Core;

public static class ClaudeLocator
{
    public static string? Find() => Installed().FirstOrDefault();

    public static IReadOnlyList<string> All() => Installed().ToArray();

    public static string? Find(string path, string home, string appData, Func<string, bool> exists) =>
        Installed(path, home, appData, exists).FirstOrDefault();

    public static IReadOnlyList<string> All(string path, string home, string appData, Func<string, bool> exists) =>
        Installed(path, home, appData, exists).ToArray();

    private static IEnumerable<string> Installed() =>
        Installed(
            Environment.GetEnvironmentVariable("PATH") ?? "",
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            File.Exists);

    public static string? FindTool(string name) =>
        Installed(
            Environment.GetEnvironmentVariable("PATH") ?? "",
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            File.Exists,
            name,
            MoreFolders()).FirstOrDefault();

    private static IEnumerable<string> MoreFolders()
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return new[]
        {
            Path.Combine(home, ".bun", "bin"),
            Path.Combine(home, ".cargo", "bin"),
            Path.Combine(home, ".volta", "bin"),
            Path.Combine(home, ".opencode", "bin"),
            Path.Combine(home, "bin"),
            Path.Combine(home, "scoop", "shims"),
            Path.Combine(local, "pnpm"),
            Path.Combine(local, "Volta", "bin"),
            Path.Combine(local, "Yarn", "bin"),
            Path.Combine(local, "cursor-agent"),
            Path.Combine(local, "Microsoft", "WinGet", "Links"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "chocolatey", "bin"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs"),
        };
    }

    private static IEnumerable<string> Installed(
        string path,
        string home,
        string appData,
        Func<string, bool> exists,
        string name = "claude",
        IEnumerable<string>? more = null
    ) =>
        Folders(path)
            .Concat(new[] { Path.Combine(home, ".local", "bin"), Path.Combine(appData, "npm") })
            .Concat(more ?? Array.Empty<string>())
            .Where(folder => !folder.TrimEnd('\\', '/').EndsWith("copilot-shim", StringComparison.OrdinalIgnoreCase))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(folder => new[] { Path.Combine(folder, $"{name}.exe"), Path.Combine(folder, $"{name}.cmd") }.FirstOrDefault(exists))
            .OfType<string>();

    public static string? FindGit() =>
        Folders(Environment.GetEnvironmentVariable("PATH") ?? "").Select(folder => Path.Combine(folder, "git.exe")).FirstOrDefault(File.Exists);

    private static IEnumerable<string> Folders(string path) =>
        path.Split(new[] { Path.PathSeparator }, StringSplitOptions.RemoveEmptyEntries).Select(p => p.Trim().Trim('"')).Where(IsUsable);

    private static bool IsUsable(string folder) =>
        folder.Length > 0 && folder.IndexOfAny(Path.GetInvalidPathChars()) < 0 && Path.IsPathRooted(folder);
}
