using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace AgentSession.Core
{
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
            var folders = new List<string> { Path.Combine(home, ".local", "bin") };
            folders.AddRange(path.Split(new[] { Path.PathSeparator }, StringSplitOptions.RemoveEmptyEntries).Select(p => p.Trim().Trim('"')).Where(IsUsable));
            folders.Add(Path.Combine(appData, "npm"));
            return folders.SelectMany(f => new[] { Path.Combine(f, "claude.exe"), Path.Combine(f, "claude.cmd") }).FirstOrDefault(exists);
        }

        private static bool IsUsable(string folder) =>
            folder.Length > 0 && folder.IndexOfAny(Path.GetInvalidPathChars()) < 0 && Path.IsPathRooted(folder);
    }
}
