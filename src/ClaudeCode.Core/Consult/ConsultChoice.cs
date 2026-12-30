using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

public sealed class ConsultChoice
{
    private const int LongestEffort = 20;

    private ConsultChoice(string action, ConsultAction does, string provider, string? model, string? effort)
    {
        Action = action;
        Does = does;
        Provider = provider;
        Model = model;
        Effort = effort;
    }

    public string Action { get; }
    internal ConsultAction Does { get; }
    internal IReadOnlyList<ImageAttachment> Pictures { get; set; } = Array.Empty<ImageAttachment>();
    public string Provider { get; }
    public string? Model { get; }
    public string? Effort { get; }

    internal static ConsultChoice? Read(JsonElement from, string? action, ConsultAction? does)
    {
        var provider = Text(from, "provider");
        var model = Text(from, "model") is { Length: > 0 } name ? name : null;
        var effort = Text(from, "effort") is { Length: > 0 } level ? level : null;
        if (action == null || does == null || provider == null) return null;
        return (model == null || ClaudeProtocol.IsModelName(model)) && (effort == null || IsEffort(effort))
            ? new ConsultChoice(action, does, provider, model, effort)
            : null;
    }

    internal static bool IsEffort(string value) => value.Length > 0 && value.Length <= LongestEffort && value.All(c => c is >= 'a' and <= 'z');
}
