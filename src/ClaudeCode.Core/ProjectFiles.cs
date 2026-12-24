using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace ClaudeCode.Core
{
    public sealed class ProjectFiles
    {
        private const int MaxFiles = 50_000;
        private const int MaxResults = 40;
        private static readonly HashSet<string> Skipped = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".git", ".vs", "bin", "obj", "node_modules", "packages", "TestResults" };
        private readonly object gate = new object();
        private string folder = "";
        private DateTime read;
        private List<string> files = new List<string>();

        public IReadOnlyList<string> Find(string root, string query)
        {
            var all = All(root);
            var wanted = query.Replace('\\', '/').Trim('"');
            return all
                .Where(f => f.IndexOf(wanted, StringComparison.OrdinalIgnoreCase) >= 0)
                .OrderBy(f => f.Substring(f.LastIndexOf('/') + 1).IndexOf(wanted, StringComparison.OrdinalIgnoreCase) switch { 0 => 0, > 0 => 1, _ => 2 })
                .ThenBy(f => f.Length)
                .Take(MaxResults)
                .ToList();
        }

        public static string? OnDrive(string? path)
        {
            try
            {
                var local = path?.Replace('/', '\\');
                if (local == null || !HasDrive(local)) return null;
                var full = Path.GetFullPath(local);
                return HasDrive(full) ? full : null;
            }
            catch (Exception error) when (error is ArgumentException || error is NotSupportedException || error is PathTooLongException)
            {
                return null;
            }
        }

        private static bool HasDrive(string path) =>
            path.Length > 2 && ((path[0] | 32) >= 'a' && (path[0] | 32) <= 'z') && path[1] == ':' && path[2] == '\\';

        public static string? Resolve(string? root, string path)
        {
            try
            {
                var local = path.Replace('/', '\\');
                var full = Path.IsPathRooted(local) ? OnDrive(local) : root == null ? null : Path.GetFullPath(Path.Combine(root, local));
                return full != null && File.Exists(full) ? full : null;
            }
            catch (Exception error) when (error is ArgumentException || error is NotSupportedException || error is PathTooLongException)
            {
                return null;
            }
        }

        private List<string> All(string root)
        {
            lock (gate)
            {
                if (folder == root && DateTime.UtcNow - read < TimeSpan.FromSeconds(30)) return files;
                files = Walk(root).Take(MaxFiles).ToList();
                folder = root;
                read = DateTime.UtcNow;
                return files;
            }
        }

        private static IEnumerable<string> Walk(string root)
        {
            var start = root.TrimEnd('\\', '/').Length + 1;
            var waiting = new Queue<string>();
            waiting.Enqueue(root);
            while (waiting.Count > 0)
            {
                FileSystemInfo[] entries;
                try
                {
                    entries = new DirectoryInfo(waiting.Dequeue()).GetFileSystemInfos();
                }
                catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
                {
                    continue;
                }
                foreach (var entry in entries)
                {
                    var isFolder = (entry.Attributes & FileAttributes.Directory) != 0;
                    if (!isFolder) yield return entry.FullName.Substring(start).Replace('\\', '/');
                    else if (!Skipped.Contains(entry.Name) && (entry.Attributes & FileAttributes.ReparsePoint) == 0) waiting.Enqueue(entry.FullName);
                }
            }
        }
    }
}
