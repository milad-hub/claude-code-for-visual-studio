using System.Collections.Generic;
using System.Text.Json;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

internal sealed class ConsultRules
{
    private const string FirstChoice = """{"provider":"claude"}""";
    private readonly HashSet<string> allowed = new HashSet<string>();
    private readonly JsonElement? settings;

    public ConsultRules(JsonElement? settings = null) => this.settings = settings?.Clone();

    public bool On => settings is { } given && Flag(given, "on") == true;
    public bool Self => On && Flag(settings!.Value, "self") == true;

    public ConsultChoice? Choice(string action)
    {
        var usual = Part(settings, "choice") ?? Parsed(FirstChoice);
        return ConsultChoice.Read(Part(Part(settings, "actions"), action) ?? usual, action);
    }

    public bool Allows(string provider)
    {
        lock (allowed) return allowed.Contains(provider);
    }

    public void Allow(string provider)
    {
        lock (allowed) allowed.Add(provider);
    }

    public void Keep(ConsultRules before)
    {
        lock (before.allowed) allowed.UnionWith(before.allowed);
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
