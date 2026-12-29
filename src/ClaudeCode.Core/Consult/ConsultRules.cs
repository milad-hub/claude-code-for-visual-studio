using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

internal sealed class ConsultRules
{
    private const string FirstChoice = """{"provider":"claude"}""";
    private const int MostOwn = 20;
    private const int LongestName = 40;
    private const int LongestText = 1000;
    private static readonly Regex Id = new Regex(@"\A[\p{L}\p{M}\p{N}-]{1,40}\z", RegexOptions.CultureInvariant);
    private static readonly Regex Breaks = new Regex(@"[\s<>]+", RegexOptions.CultureInvariant);
    private readonly HashSet<(string Provider, bool Changes)> allowed = new HashSet<(string Provider, bool Changes)>();
    private readonly JsonElement? settings;

    public ConsultRules(JsonElement? settings = null)
    {
        this.settings = settings?.Clone();
        Own = Made(this.settings);
    }

    public IReadOnlyDictionary<string, ConsultAction> Own { get; }

    public bool On => settings is { } given && Flag(given, "on") == true;
    public bool Self => On && Flag(settings!.Value, "self") == true;

    public ConsultAction? Action(string? id) =>
        id == null ? null
        : ConsultAction.All.TryGetValue(id, out var known) || Own.TryGetValue(id, out known) ? known
        : null;

    public ConsultChoice? Choice(string action)
    {
        var usual = Part(settings, "choice") ?? Parsed(FirstChoice);
        return ConsultChoice.Read(Part(Part(settings, "actions"), action) ?? usual, action, Action(action));
    }

    public bool Allows(string provider, bool changes)
    {
        lock (allowed) return allowed.Contains((provider, changes));
    }

    public void Allow(string provider, bool changes)
    {
        lock (allowed) allowed.UnionWith(new[] { (provider, false), (provider, changes) });
    }

    public void Keep(ConsultRules before)
    {
        lock (before.allowed) allowed.UnionWith(before.allowed);
    }

    private static Dictionary<string, ConsultAction> Made(JsonElement? settings)
    {
        var own = new Dictionary<string, ConsultAction>();
        if (!(settings is { ValueKind: JsonValueKind.Object } given) || !given.TryGetProperty("own", out var items)) return own;
        if (items.ValueKind != JsonValueKind.Array) return own;
        foreach (var item in items.EnumerateArray().Where(item => item.ValueKind == JsonValueKind.Object).Take(MostOwn))
        {
            var id = Text(item, "id") ?? "";
            var name = Line(item, "name", LongestName);
            if (name.Length == 0 || !Id.IsMatch(id) || ConsultAction.All.ContainsKey(id)) continue;
            own[id] = ConsultAction.Own(name, Line(item, "when", LongestText), Line(item, "check", LongestText), Flag(item, "changes") == true);
        }
        return own;
    }

    private static string Line(JsonElement item, string name, int longest)
    {
        var text = Breaks.Replace(Text(item, name) ?? "", " ").Trim();
        return text.Length > longest ? text.Substring(0, longest) : text;
    }

    private static JsonElement? Part(JsonElement? from, string name) =>
        from is { ValueKind: JsonValueKind.Object } given && given.TryGetProperty(name, out var part) && part.ValueKind == JsonValueKind.Object
            ? part
            : (JsonElement?)null;

    private static JsonElement Parsed(string json)
    {
        using (var document = JsonDocument.Parse(json)) return document.RootElement.Clone();
    }
}
