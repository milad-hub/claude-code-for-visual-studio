using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

internal sealed class PluginCatalog
{
    private readonly Func<string> executable;
    private volatile Available? available;
    private int changes;

    public PluginCatalog(Func<string> executable) => this.executable = executable;

    public string List(string folder)
    {
        var claude = executable();
        var markets = Task.Run(() => JsonNode.Parse(ClaudeCommand.Run(claude, ClaudeCommand.ListMarketplaces, folder)) as JsonArray);
        var list = JsonNode.Parse(ClaudeCommand.Run(claude, ClaudeCommand.ListPlugins, folder)) as JsonArray;
        return new JsonObject
        {
            ["kind"] = "plugins",
            ["items"] = Pick(list, "id", "version", "scope", "enabled", "notes", "displayName", "summary", "hasUserConfig", "projectEnabled"),
            ["markets"] = Pick(markets.GetAwaiter().GetResult(), "name", "source", "repo", "url", "path"),
        }.ToJsonString();
    }

    public string Search(string folder, string query)
    {
        var known = Known(folder);
        var words = query.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
        bool Has(JsonObject item, string field, string word) => item[field]?.ToString().IndexOf(word, StringComparison.OrdinalIgnoreCase) >= 0;
        var found = known.Where(p => words.All(w => Has(p, "name", w) || Has(p, "description", w) || Has(p, "marketplaceName", w)))
            .OrderByDescending(p => words.Length > 0 && words.All(w => Has(p, "name", w)))
            .ThenByDescending(p => p["installCount"] is JsonValue count && count.TryGetValue<double>(out var installs) ? installs : 0)
            .ToList();
        return new JsonObject
        {
            ["kind"] = "pluginResults",
            ["query"] = query,
            ["total"] = found.Count,
            ["items"] = new JsonArray(found.Take(40).Select(p => p.DeepClone()).ToArray()),
        }.ToJsonString();
    }

    private JsonObject[] Known(string folder)
    {
        if (available is { } kept && kept.Folder == folder) return kept.Plugins;
        var before = Volatile.Read(ref changes);
        var answer = JsonNode.Parse(ClaudeCommand.Run(executable(), ClaudeCommand.ListAvailable, folder, 60000)) as JsonObject;
        var plugins = (answer?["available"] as JsonArray ?? new JsonArray())
            .OfType<JsonObject>()
            .Select(p => Pick(p, new[] { "pluginId", "name", "description", "marketplaceName", "installCount" }))
            .ToArray();
        if (before == Volatile.Read(ref changes)) available = new Available(folder, plugins);
        return plugins;
    }

    public void Change(string folder, string action, string plugin, string scope)
    {
        ClaudeCommand.Run(executable(), ClaudeCommand.PluginChange(action, plugin.Trim(), scope), folder, 180000);
        if (!action.EndsWith("Market", StringComparison.Ordinal)) return;
        Interlocked.Increment(ref changes);
        available = null;
    }

    public string Options(string folder, string plugin) =>
        Shown(
            plugin,
            JsonNode.Parse(ClaudeCommand.Run(executable(), ClaudeCommand.PluginOptions(plugin, false), folder)) as JsonObject ?? throw new JsonException()
        );

    public void SetOptions(string folder, string plugin, string values) =>
        ClaudeCommand.Run(executable(), ClaudeCommand.PluginOptions(plugin, true), folder, 60000, values);

    private static string Shown(string name, JsonObject found)
    {
        if (found["schema"] is JsonObject schema && found["inputs"] is JsonObject inputs)
            foreach (
                var secret in schema
                    .Where(o => (o.Value as JsonObject)?["sensitive"] is JsonValue flag && flag.TryGetValue<bool>(out var on) && on)
                    .Select(o => o.Key)
                    .ToList()
            )
                inputs[secret] = "";
        return new JsonObject
        {
            ["kind"] = "pluginOptions",
            ["name"] = name,
            ["options"] = Pick(found, new[] { "displayName", "schema", "inputs", "choices", "configured" }),
        }.ToJsonString();
    }

    private static JsonArray Pick(JsonArray? list, params string[] names) =>
        new JsonArray((list ?? new JsonArray()).OfType<JsonObject>().Select(item => (JsonNode?)Pick(item, names)).ToArray());

    private static JsonObject Pick(JsonObject item, string[] names)
    {
        var picked = new JsonObject();
        foreach (var name in names)
            if (item[name] is { } value) picked[name] = value.DeepClone();
        return picked;
    }

    private sealed class Available
    {
        public Available(string folder, JsonObject[] plugins)
        {
            Folder = folder;
            Plugins = plugins;
        }

        public string Folder { get; }
        public JsonObject[] Plugins { get; }
    }
}
