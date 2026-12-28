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

    private static IEnumerable<string> Installed(string path, string home, string appData, Func<string, bool> exists) =>
        Folders(path)
            .Concat(new[] { Path.Combine(home, ".local", "bin"), Path.Combine(appData, "npm") })
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select(folder => new[] { Path.Combine(folder, "claude.exe"), Path.Combine(folder, "claude.cmd") }.FirstOrDefault(exists))
            .OfType<string>();

    public static string? FindGit() =>
        Folders(Environment.GetEnvironmentVariable("PATH") ?? "").Select(folder => Path.Combine(folder, "git.exe")).FirstOrDefault(File.Exists);

    private static IEnumerable<string> Folders(string path) =>
        path.Split(new[] { Path.PathSeparator }, StringSplitOptions.RemoveEmptyEntries).Select(p => p.Trim().Trim('"')).Where(IsUsable);

    private static bool IsUsable(string folder) =>
        folder.Length > 0 && folder.IndexOfAny(Path.GetInvalidPathChars()) < 0 && Path.IsPathRooted(folder);
}
