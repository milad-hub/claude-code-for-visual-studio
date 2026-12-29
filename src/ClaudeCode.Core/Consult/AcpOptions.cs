using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

internal sealed class AcpOptions
{
    private readonly AcpTalk talk;
    private readonly JsonObject opened;
    private JsonArray? given;

    public AcpOptions(AcpTalk talk, JsonObject opened)
    {
        this.talk = talk;
        this.opened = opened;
        given = opened["configOptions"] as JsonArray;
        Session = opened["sessionId"]?.ToString() ?? throw new IOException("It opened no session.");
    }

    public string Session { get; }

    public bool Changes => Option("model") != null;

    public IReadOnlyList<(string Id, string Name)> Of(string category)
    {
        if (Option(category) is { } option) return Values(option["options"] as JsonArray).Select(value => Named(value, "value")).ToList();
        var old = category switch
        {
            "model" => (opened["models"]?["availableModels"], "modelId"),
            "mode" => (opened["modes"]?["availableModes"], "id"),
            _ => (null, ""),
        };
        return Values(old.Item1 as JsonArray).Select(value => Named(value, old.Item2)).ToList();
    }

    public async Task ChooseAsync(string category, string value, CancellationToken cancel)
    {
        if (Of(category).All(offered => offered.Id != value))
        {
            if (category == "thought_level") return;
            throw new IOException($"It does not offer {value} now.");
        }
        var about = new JsonObject { ["sessionId"] = Session };
        if (Option(category) is { } option)
        {
            about["configId"] = option["id"]?.ToString();
            about["value"] = value;
            var answer = await talk.AskAsync("session/set_config_option", about, cancel).ConfigureAwait(false);
            given = answer["configOptions"] as JsonArray ?? given;
            return;
        }
        about[category == "mode" ? "modeId" : "modelId"] = value;
        await talk.AskAsync(category == "mode" ? "session/set_mode" : "session/set_model", about, cancel).ConfigureAwait(false);
    }

    private JsonObject? Option(string category) =>
        Values(given).FirstOrDefault(option => option["options"] is JsonArray && (option["category"] ?? option["id"])?.ToString() == category);

    private static IEnumerable<JsonObject> Values(JsonArray? from) =>
        (from ?? new JsonArray()).OfType<JsonObject>().SelectMany(value => value["group"] == null ? new[] { value } : Values(value["options"] as JsonArray));

    private static (string Id, string Name) Named(JsonObject value, string key)
    {
        var id = value[key]?.ToString() ?? "";
        return (id, value["name"]?.ToString() ?? id);
    }
}
