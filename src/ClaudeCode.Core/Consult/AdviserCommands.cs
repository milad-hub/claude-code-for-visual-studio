using System;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

internal sealed class AdviserCommands
{
    private readonly Func<string?> claude;

    public AdviserCommands(Func<string?> claude) => this.claude = claude;

    public OwnAdvisers Own { get; set; } = new OwnAdvisers();

    public string? Answer(JsonElement command, string folder) => Reply(command, folder)?.ToJsonString();

    private JsonObject? Reply(JsonElement command, string folder)
    {
        switch (Text(command, "kind"))
        {
            case "advisers":
                return List(null);
            case "adviserModels":
                var provider = Text(command, "provider");
                return KnownAdvisers.With(claude, Own).FirstOrDefault(adviser => adviser.Id == provider)?.ListModels(folder, Text(command, "model"));
            case "tryAdviser":
                return Tried(Read(command.GetProperty("item")), folder);
            case "saveOwnAdvisers":
                return List(Saved(command));
            default:
                return null;
        }
    }

    private static JsonObject Tried(OwnAdviser own, string folder)
    {
        JsonObject answer;
        try
        {
            var adviser = OwnAdvisers.Made(own);
            answer = adviser.IsInstalled ? adviser.ListModels(folder) : new JsonObject { ["problem"] = "The command was not found on this computer." };
        }
        catch (ArgumentException error)
        {
            answer = new JsonObject { ["problem"] = error.Message };
        }
        answer["kind"] = "adviserTried";
        answer["provider"] = own.Id;
        return answer;
    }

    private string? Saved(JsonElement command)
    {
        try
        {
            Own.Save(command.GetProperty("items").EnumerateArray().Select(Read).ToArray());
            return null;
        }
        catch (Exception error) when (BackgroundWork.IsExpected(error))
        {
            return error.Message;
        }
    }

    private JsonObject List(string? problem)
    {
        var own = Own.List().ToDictionary(item => item.Id);
        var looks = KnownAdvisers.With(claude, Own).Select(adviser =>
        {
            var look = adviser.Look();
            if (own.TryGetValue(adviser.Id, out var made)) look["own"] = new JsonObject { ["type"] = made.Type, ["place"] = made.Place, ["key"] = made.Key };
            return look;
        });
        var answer = new JsonObject { ["kind"] = "advisers", ["items"] = ListOf(looks) };
        if (problem != null) answer["problem"] = problem;
        return answer;
    }

    private static OwnAdviser Read(JsonElement item) => new OwnAdviser
    {
        Id = Text(item, "id") ?? "",
        Name = Text(item, "name") ?? "",
        Type = Text(item, "type") ?? "",
        Place = Text(item, "place") ?? "",
        Key = Text(item, "key"),
    };
}
