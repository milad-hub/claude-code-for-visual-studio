using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace ClaudeCode.Core;

public sealed class OpenChat
{
    public int Window { get; set; }
    public string Session { get; set; } = "";
    public bool Editor { get; set; }
}

public sealed class OpenChats : IDisposable
{
    private static readonly TimeSpan Longest = TimeSpan.FromDays(30);
    private readonly Dictionary<string, Kept> folders = new Dictionary<string, Kept>(StringComparer.OrdinalIgnoreCase);
    private readonly string place;

    public OpenChats(string place) => this.place = place;

    public IReadOnlyList<OpenChat> In(string folder) => Open(folder).Chats;

    public string? Session(string folder, int window) => In(folder).FirstOrDefault(chat => chat.Window == window)?.Session;

    public IReadOnlyList<int> Windows()
    {
        var files = Directory.Exists(place) ? Directory.GetFiles(place, "*.json") : Array.Empty<string>();
        return files.SelectMany(Read).Concat(folders.Values.SelectMany(kept => kept.Chats)).Select(chat => chat.Window).Distinct().ToArray();
    }

    public void Keep(string folder, int window, string session, bool editor)
    {
        var kept = Open(folder);
        var chat = kept.Chats.Find(one => one.Window == window);
        if (chat == null ? session.Length == 0 : chat.Session == session && chat.Editor == editor) return;
        kept.Chats.RemoveAll(one => one.Window == window);
        if (session.Length > 0) kept.Chats.Add(new OpenChat { Window = window, Session = session, Editor = editor });
        Write(kept);
    }

    public void Dispose()
    {
        foreach (var kept in folders.Values) kept.File?.Dispose();
        folders.Clear();
    }

    private Kept Open(string folder)
    {
        if (folders.TryGetValue(folder, out var known)) return known;
        var kept = new Kept();
        folders.Add(folder, kept);
        try
        {
            Directory.CreateDirectory(place);
            foreach (var old in Directory.GetFiles(place, "*.json").Where(file => DateTime.UtcNow - File.GetLastWriteTimeUtc(file) > Longest)) File.Delete(old);
            kept.File = new FileStream(Path.Combine(place, NameOf(folder)), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.Read);
            kept.Chats.AddRange(Parse(kept.File));
            Write(kept);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
        }
        return kept;
    }

    private static void Write(Kept kept)
    {
        if (kept.File == null) return;
        var bytes = JsonSerializer.SerializeToUtf8Bytes(kept.Chats);
        try
        {
            kept.File.SetLength(0);
            kept.File.Write(bytes, 0, bytes.Length);
            kept.File.Flush(true);
        }
        catch (IOException)
        {
        }
    }

    private static IReadOnlyList<OpenChat> Read(string file)
    {
        try
        {
            using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) return Parse(stream);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return Array.Empty<OpenChat>();
        }
    }

    private static IReadOnlyList<OpenChat> Parse(Stream stream)
    {
        try
        {
            var chats = stream.Length == 0 ? null : JsonSerializer.Deserialize<List<OpenChat?>>(stream);
            return chats == null ? Array.Empty<OpenChat>() : chats.OfType<OpenChat>().Where(chat => !string.IsNullOrEmpty(chat.Session)).ToArray();
        }
        catch (JsonException)
        {
            return Array.Empty<OpenChat>();
        }
    }

    private static string NameOf(string folder)
    {
        using (var hash = SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(folder.ToLowerInvariant()))).Replace("-", "") + ".json";
    }

    private sealed class Kept
    {
        public List<OpenChat> Chats { get; } = new List<OpenChat>();
        public FileStream? File { get; set; }
    }
}
