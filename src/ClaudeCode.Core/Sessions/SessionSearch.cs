using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

public sealed class SessionMatch
{
    internal SessionMatch(SessionInfo session, string message, string text, int count)
    {
        Session = session;
        Message = message;
        Text = text;
        Count = count;
    }

    public SessionInfo Session { get; }
    public string Message { get; }
    public string Text { get; }
    public int Count { get; }
}

public sealed class SessionSearch
{
    private const int Before = 50;
    private const int After = 150;
    private const string Hidden =
        "system-reminder|task-notification|ide_selection|ide_opened_file|ide_diagnostics|attached_files|consult_request|local-command-[a-z]+";
    private static readonly string[] Aside = { "isSidechain", "isMeta", "isCompactSummary" };
    private static readonly Regex NotTyped = new Regex($@"<({Hidden})(?: [^>]*)?>.*?(?:</\1>|\z)", RegexOptions.Singleline | RegexOptions.CultureInvariant);
    private static readonly Regex Spaces = new Regex(@"\s+", RegexOptions.CultureInvariant);
    private readonly Regex wanted;
    private readonly string word;

    public SessionSearch(string query)
    {
        var words = Spaces.Split(query.Trim());
        wanted = new Regex(string.Join(@"\s+", words.Select(Regex.Escape)), RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        word = Regex.Split(query, @"[^\p{L}\p{N}]+").OrderByDescending(part => part.Length).First();
    }

    public SessionMatch? In(SessionInfo session, string file, CancellationToken cancel)
    {
        var count = 0;
        string message = "", text = "";
        using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16))
        using (var reader = new StreamReader(stream, Encoding.UTF8, false, 1 << 16))
            while (reader.ReadLine() is { } line)
            {
                cancel.ThrowIfCancellationRequested();
                if (line.IndexOf(word, StringComparison.OrdinalIgnoreCase) < 0 || !SessionStore.TryParse(line, out var record)) continue;
                foreach (var said in Said(record))
                {
                    var found = wanted.Matches(said);
                    if (found.Count == 0) continue;
                    count += found.Count;
                    message = Text(record, "uuid") ?? "";
                    text = Around(said, found[found.Count - 1]);
                }
            }
        return count == 0 ? null : new SessionMatch(session, message, text, count);
    }

    private static IEnumerable<string> Said(JsonElement record)
    {
        var type = Text(record, "type");
        if (type is not ("user" or "assistant") || Aside.Any(name => Flag(record, name) == true)) return Array.Empty<string>();
        if (!record.TryGetProperty("message", out var message) || message.ValueKind != JsonValueKind.Object) return Array.Empty<string>();
        if (!message.TryGetProperty("content", out var content)) return Array.Empty<string>();
        var texts = content.ValueKind switch
        {
            JsonValueKind.String => new[] { content.GetString()! },
            JsonValueKind.Array => content.EnumerateArray().Where(IsText).Select(part => Text(part, "text") ?? "").ToArray(),
            _ => Array.Empty<string>(),
        };
        return type == "user" ? texts.Select(text => NotTyped.Replace(text, "")) : texts;
    }

    private static bool IsText(JsonElement part) => part.ValueKind == JsonValueKind.Object && Text(part, "type") == "text";

    private static string Around(string text, Match match)
    {
        var from = Math.Max(0, match.Index - Before);
        var to = Math.Min(text.Length, match.Index + match.Length + After);
        if (from > 0 && char.IsLowSurrogate(text[from])) from++;
        if (to < text.Length && char.IsLowSurrogate(text[to])) to--;
        var part = Spaces.Replace(text.Substring(from, to - from), " ").Trim();
        return (from > 0 ? "…" : "") + part + (to < text.Length ? "…" : "");
    }
}
