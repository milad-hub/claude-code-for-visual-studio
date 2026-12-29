using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

internal sealed class PermissionRequests
{
    public const string YesForThisChat = "yes, for this chat";
    private const string Chosen = "chosen_input";
    private const string Refused = "The user said no. Stop and wait for their next message.";
    private readonly ConcurrentDictionary<string, JsonObject> pending = new ConcurrentDictionary<string, JsonObject>();
    private readonly ConcurrentDictionary<string, TaskCompletionSource<string?>> questions = new ConcurrentDictionary<string, TaskCompletionSource<string?>>();

    public static bool Supports(JsonObject request) => IsPermission(request) || IsFlagged(request) || IsForm(request);

    public void Add(string id, JsonObject request) => pending[id] = request;

    public void Remove(string id) => pending.TryRemove(id, out _);

    public void Clear() => pending.Clear();

    public FileChange? Proposed(string id) =>
        pending.TryGetValue(id, out var asked) && Input(asked) is { } input ? FileChanges.Proposed(asked["tool_name"]?.ToString() ?? "", input) : null;

    public void Change(string id, FileChange shown, string text)
    {
        if (FileChanges.Same(text, shown.After ?? "") || !pending.TryGetValue(id, out var asked) || !(Input(asked) is { } input)) return;
        Take(id, asked, FileChanges.Changed(asked["tool_name"]?.ToString() ?? "", input, shown, text));
    }

    public void Pick(string id, string text)
    {
        if (
            pending.TryGetValue(id, out var asked)
            && asked["input"] is JsonObject input
            && FileChanges.Picked(asked["tool_name"]?.ToString() ?? "", input, text) is { } picked
        )
            Take(id, asked, picked);
    }

    public string? Answer(JsonElement command, string? added = null)
    {
        var id = Text(command, "id") ?? "";
        if (!pending.TryGetValue(id, out var asked) || IsForm(asked) || !pending.TryRemove(id, out _)) return null;
        if (questions.TryRemove(id, out var question))
        {
            var yes = Flag(command, "always") == true ? YesForThisChat : null;
            question.TrySetResult(Flag(command, "allow") == true ? yes : Text(command, "message") ?? Refused);
            return null;
        }
        if (IsFlagged(asked))
        {
            var choice = Text(command, "choice");
            return ClaudeProtocol.DialogChoice(id, ClaudeProtocol.FlaggedChoices.Contains(choice) ? choice : null);
        }
        var message = Text(command, "message") + added is { Length: > 0 } told ? told : null;
        if (Flag(command, "allow") != true) return ClaudeProtocol.Deny(id, message ?? Refused, message == null && asked["agent_id"] == null);
        var tool = asked["tool_name"]?.ToString();
        var input = (JsonObject)Input(asked)!.DeepClone();
        if (tool == "AskUserQuestion" && command.TryGetProperty("answers", out var answers) && answers.ValueKind == JsonValueKind.Object)
            input["answers"] = JsonNode.Parse(answers.GetRawText());
        JsonNode? permissions = null;
        if (Flag(command, "always") == true) permissions = asked["permission_suggestions"];
        if (tool == "ExitPlanMode" && Text(command, "mode") is { } mode && ClaudeProtocol.Modes.Contains(mode))
            permissions = new JsonArray(new JsonObject { ["type"] = "setMode", ["mode"] = mode, ["destination"] = "session" });
        return ClaudeProtocol.Allow(id, input, permissions);
    }

    public string? AnswerForm(JsonElement command)
    {
        var id = Text(command, "id") ?? "";
        if (!pending.TryGetValue(id, out var asked) || !IsForm(asked) || !pending.TryRemove(id, out _)) return null;
        var fields = (asked["requested_schema"] as JsonObject)?["properties"] as JsonObject;
        var content = fields == null ? null : Object(command, "content") ?? new JsonObject();
        foreach (var unknown in content?.Select(f => f.Key).Where(name => !fields!.ContainsKey(name)).ToList() ?? new List<string>()) content!.Remove(unknown);
        return ClaudeProtocol.FormAnswer(id, Text(command, "action"), content);
    }

    public async Task<string?> ConfirmAsync(string id, string tool, JsonObject about, Action<JsonObject> show, CancellationToken cancel)
    {
        var body = new JsonObject
        {
            ["subtype"] = "can_use_tool",
            ["tool_name"] = ToolServer.Prefix + tool,
            ["input"] = about,
            ["mcp_server"] = new JsonObject { ["name"] = ToolServer.Name, ["source"] = "sdk" },
        };
        var question = questions[id] = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
        pending[id] = body;
        show(new JsonObject { ["type"] = "control_request", ["request_id"] = id, ["request"] = body.DeepClone() });
        using (cancel.Register(() => question.TrySetCanceled()))
        {
            try
            {
                return await question.Task.ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                show(new JsonObject { ["type"] = "control_cancel_request", ["request_id"] = id });
                throw;
            }
            finally
            {
                questions.TryRemove(id, out _);
                pending.TryRemove(id, out _);
            }
        }
    }

    private void Take(string id, JsonObject asked, JsonObject input)
    {
        var changed = (JsonObject)asked.DeepClone();
        changed[Chosen] = input;
        pending.TryUpdate(id, changed, asked);
    }

    private static JsonObject? Input(JsonObject asked) => (asked[Chosen] ?? asked["input"]) as JsonObject;

    private static bool IsPermission(JsonObject request) =>
        request["subtype"]?.ToString() == "can_use_tool" && request["input"] is JsonObject;

    private static bool IsForm(JsonObject request) => request["subtype"]?.ToString() == "elicitation";

    private static bool IsFlagged(JsonObject request) =>
        request["subtype"]?.ToString() == "request_user_dialog" && request["dialog_kind"]?.ToString() == ClaudeProtocol.FlaggedDialog;
}
