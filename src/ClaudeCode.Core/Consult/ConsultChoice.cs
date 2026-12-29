using System.Linq;
using System.Text.Json;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

public sealed class ConsultChoice
{
    private const int LongestEffort = 20;

    private ConsultChoice(string action, string provider, string? model, string? effort)
    {
        Action = action;
        Provider = provider;
        Model = model;
        Effort = effort;
    }

    public string Action { get; }
    public string Provider { get; }
    public string? Model { get; }
    public string? Effort { get; }

    public static ConsultChoice? Read(JsonElement from, string? action)
    {
        var provider = Text(from, "provider");
        var model = Text(from, "model") is { Length: > 0 } name ? name : null;
        var effort = Text(from, "effort") is { Length: > 0 } level ? level : null;
        var known = action != null && provider != null && ConsultAction.All.ContainsKey(action);
        return known && (model == null || ClaudeProtocol.IsModelName(model)) && (effort == null || IsEffort(effort))
            ? new ConsultChoice(action!, provider!, model, effort)
            : null;
    }

    internal static bool IsEffort(string value) => value.Length > 0 && value.Length <= LongestEffort && value.All(c => c is >= 'a' and <= 'z');
}
