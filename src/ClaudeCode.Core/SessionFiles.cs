using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core
{
    public sealed class SessionFiles
    {
        private const int MaxTitle = 200;
        private const int LinesChecked = 200;
        private const string Extension = ".jsonl";
        private readonly SessionStore store;

        public SessionFiles(SessionStore store) => this.store = store;

        public string PathOf(string folder, string id, bool archived)
        {
            var project = store.ProjectFolder(folder, archived);
            var file = project != null && SessionStore.IsSessionId(id) ? Path.Combine(project, id + Extension) : null;
            if (file == null || !File.Exists(file)) throw new InvalidOperationException("This session no longer exists. Refresh the list.");
            if (archived) Plain(store.Archive, project!);
            Plain(file, SideFolder(file));
            return file;
        }

        public void Rename(string folder, string id, string title, bool archived)
        {
            var file = new FileInfo(PathOf(folder, id, archived));
            var name = CleanTitle(title);
            var record = JsonSerializer.Serialize(new Dictionary<string, string> { ["type"] = "custom-title", ["sessionId"] = id, ["customTitle"] = name }) + "\n";
            var modified = file.LastWriteTimeUtc;
            var length = file.Length;
            int written;
            using (var stream = new FileStream(file.FullName, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite | FileShare.Delete))
            {
                var ended = stream.Length == 0;
                if (!ended)
                {
                    stream.Seek(-1, SeekOrigin.End);
                    ended = stream.ReadByte() == '\n';
                }
                var bytes = new UTF8Encoding(false).GetBytes(ended ? record : "\n" + record);
                stream.Seek(0, SeekOrigin.End);
                stream.Write(bytes, 0, bytes.Length);
                written = bytes.Length;
            }
            file.Refresh();
            if (file.Length == length + written) file.LastWriteTimeUtc = modified;
        }

        public static string CleanTitle(string title)
        {
            var name = Regex.Replace(title, @"[\p{Cc}\s]+", " ").Trim();
            if (name.Length == 0) throw new ArgumentException("Type a name first.");
            return name.Length > MaxTitle ? name.Substring(0, MaxTitle).TrimEnd() : name;
        }

        public void Move(string folder, string id, bool archive)
        {
            var from = PathOf(folder, id, !archive);
            var project = Path.GetFileName(Path.GetDirectoryName(from)!);
            var target = Path.Combine(archive ? store.Archive : store.Projects, project);
            if (archive) Plain(store.Archive, target);
            Directory.CreateDirectory(target);
            MoveBoth(from, Path.Combine(target, id + Extension));
        }

        public void Delete(string folder, string id, string version, bool archived)
        {
            var file = PathOf(folder, id, archived);
            if (SessionStore.Version(new FileInfo(file)) != version) throw Changed();
            var aside = $"{file}.{Guid.NewGuid():N}.deleting";
            MoveBoth(file, aside);
            try
            {
                if (SessionStore.Version(new FileInfo(aside)) != version) throw Changed();
                File.Delete(aside);
            }
            catch
            {
                MoveBoth(aside, file);
                throw;
            }
            var side = SideFolder(aside);
            if (!Directory.Exists(side)) return;
            try
            {
                Directory.Delete(side, true);
            }
            catch (Exception error) when (error is IOException || error is UnauthorizedAccessException)
            {
                throw new IOException($"The session was deleted, but its folder was not. Delete it by hand: {side}");
            }
        }

        public void Export(string folder, string id, bool archived, string target)
        {
            var file = PathOf(folder, id, archived);
            var full = Path.GetFullPath(target);
            var config = Path.GetFullPath(store.Config).TrimEnd('\\', '/') + Path.DirectorySeparatorChar;
            if (full.StartsWith(config, StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Choose a folder outside Claude's own folder.");
            CopyBoth(file, full);
        }

        public string? Import(string folder, string source)
        {
            var id = Path.GetFileNameWithoutExtension(source);
            if (!SessionStore.IsSessionId(id) || !Path.GetExtension(source).Equals(Extension, StringComparison.OrdinalIgnoreCase)) return "its name is not a session ID";
            if (!BelongsTo(source, id)) return "it is not a Claude Code session with this ID";
            if (store.ProjectFolder(folder, true) is { } old && File.Exists(Path.Combine(old, id + Extension))) return "it is in the archive";
            var project = store.ProjectFolder(folder, false) ?? store.NewProjectFolder(folder);
            var target = Path.Combine(project, id + Extension);
            if (File.Exists(target) || Directory.Exists(SideFolder(target))) return "it is already in this folder";
            Plain(source, SideFolder(source));
            Directory.CreateDirectory(project);
            CopyBoth(source, target);
            return null;
        }

        private static bool BelongsTo(string file, string id)
        {
            var found = false;
            using (var reader = new StreamReader(new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete), Encoding.UTF8))
                for (var i = 0; i < LinesChecked && reader.ReadLine() is { } line; i++)
                {
                    if (!SessionStore.TryParse(line, out var record)) continue;
                    if (Text(record, "type") == "session_meta") return false;
                    if (string.Equals(Text(record, "sessionId"), id, StringComparison.OrdinalIgnoreCase)) found = true;
                }
            return found;
        }

        private static string? Text(JsonElement record, string name) =>
            record.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

        private static string SideFolder(string file)
        {
            var name = Path.GetFileName(file);
            var at = name.IndexOf(Extension, StringComparison.OrdinalIgnoreCase);
            return Path.Combine(Path.GetDirectoryName(file)!, at < 0 ? name + ".files" : name.Remove(at, Extension.Length));
        }

        private static void MoveBoth(string from, string to)
        {
            string side = SideFolder(from), sideTo = SideFolder(to);
            if (File.Exists(to) || Directory.Exists(sideTo)) throw new InvalidOperationException("A session with this ID is already there. Nothing was changed.");
            File.Move(from, to);
            if (!Directory.Exists(side)) return;
            try
            {
                Directory.Move(side, sideTo);
            }
            catch
            {
                File.Move(to, from);
                throw;
            }
        }

        private static void CopyBoth(string from, string to)
        {
            string side = SideFolder(from), sideTo = SideFolder(to), mark = $".{Guid.NewGuid():N}.copying";
            if (File.Exists(to) || Directory.Exists(sideTo)) throw new InvalidOperationException("A file or folder with this name is already there. Nothing was changed.");
            try
            {
                using (var source = new FileStream(from, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                using (var copy = new FileStream(to + mark, FileMode.CreateNew, FileAccess.Write))
                    source.CopyTo(copy);
                if (Directory.Exists(side)) CopyFolder(new DirectoryInfo(side), sideTo + mark);
                var both = Directory.Exists(sideTo + mark);
                if (both) Directory.Move(sideTo + mark, sideTo);
                try
                {
                    File.Move(to + mark, to);
                }
                catch
                {
                    if (both) Directory.Move(sideTo, sideTo + mark);
                    throw;
                }
            }
            finally
            {
                if (File.Exists(to + mark)) File.Delete(to + mark);
                if (Directory.Exists(sideTo + mark)) Directory.Delete(sideTo + mark, true);
            }
        }

        private static void CopyFolder(DirectoryInfo from, string to)
        {
            Directory.CreateDirectory(to);
            foreach (var item in from.EnumerateFileSystemInfos().Where(i => (i.Attributes & FileAttributes.ReparsePoint) == 0))
                if (item is DirectoryInfo inner) CopyFolder(inner, Path.Combine(to, inner.Name));
                else ((FileInfo)item).CopyTo(Path.Combine(to, item.Name), false);
        }

        private static void Plain(params string[] paths)
        {
            foreach (var path in paths)
                if ((File.Exists(path) || Directory.Exists(path)) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                    throw new InvalidOperationException($"{Path.GetFileName(path)} is a link, so nothing was changed.");
        }

        private static InvalidOperationException Changed() =>
            new InvalidOperationException("This session was used after the list was loaded. Refresh and try again.");
    }
}
