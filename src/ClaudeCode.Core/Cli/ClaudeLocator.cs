using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace ClaudeCode.Core;

public static class ClaudeLocator
{
    public static string? Find() =>
        Find(
            Environment.GetEnvironmentVariable("PATH") ?? "",
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            File.Exists);

    public static string? Find(string path, string home, string appData, Func<string, bool> exists)
    {
        var folders = Folders(path).Concat(new[] { Path.Combine(home, ".local", "bin"), Path.Combine(appData, "npm") });
        return folders.SelectMany(f => new[] { Path.Combine(f, "claude.exe"), Path.Combine(f, "claude.cmd") }).FirstOrDefault(exists);
    }

    public static string? FindGit() =>
        Folders(Environment.GetEnvironmentVariable("PATH") ?? "").Select(folder => Path.Combine(folder, "git.exe")).FirstOrDefault(File.Exists);

    private static IEnumerable<string> Folders(string path) =>
        path.Split(new[] { Path.PathSeparator }, StringSplitOptions.RemoveEmptyEntries).Select(p => p.Trim().Trim('"')).Where(IsUsable);

    private static bool IsUsable(string folder) =>
        folder.Length > 0 && folder.IndexOfAny(Path.GetInvalidPathChars()) < 0 && Path.IsPathRooted(folder);
}
