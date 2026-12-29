using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;

namespace ClaudeCode.Core;

public sealed class ImageAttachment
{
    public ImageAttachment(string mediaType, string base64)
    {
        MediaType = mediaType;
        Base64 = base64;
    }

    public string MediaType { get; }
    public string Base64 { get; }
}

public sealed class StartOptions
{
    public string? ResumeId { get; set; }
    public string? ResumeAt { get; set; }
    public string? Model { get; set; }
    public string? Effort { get; set; }
    public string? Mode { get; set; }
    public bool Browser { get; set; }
    public bool Fork { get; set; }
    public bool Suggestions { get; set; }
}

public static class ClaudeProtocol
{
    public static readonly IReadOnlyCollection<string> Modes = new[] { "manual", "default", "acceptEdits", "plan", "auto" };
    public static readonly IReadOnlyCollection<string> Efforts = new[] { "low", "medium", "high", "xhigh", "max" };

    public static string Arguments(StartOptions options)
    {
        var args = new List<string>
        {
            "-p",
            "--input-format", "stream-json",
            "--output-format", "stream-json",
            "--verbose",
            "--include-partial-messages",
            "--replay-user-messages",
            "--permission-prompt-tool", "stdio",
        };
        if (options.ResumeId != null) args.AddRange(new[] { "--resume", Checked(options.ResumeId, SessionStore.IsSessionId) });
        if (options.ResumeAt != null) args.AddRange(new[] { "--resume-session-at", Checked(options.ResumeAt, SessionStore.IsSessionId) });
        if (options.Fork && options.ResumeId != null) args.Add("--fork-session");
        if (options.Suggestions) args.Add("--prompt-suggestions");
        AddChoices(args, options);
        return string.Join(" ", args);
    }

    public static string RemoteArguments(StartOptions options)
    {
        var args = new List<string> { "--resume", Checked(options.ResumeId ?? "", SessionStore.IsSessionId) };
        AddChoices(args, options);
        args.Add("--remote-control");
        return string.Join(" ", args);
    }

    private static void AddChoices(List<string> args, StartOptions options)
    {
        if (options.Model != null) args.AddRange(new[] { "--model", Checked(options.Model, IsModelName) });
        if (options.Effort != null) args.AddRange(new[] { "--effort", Checked(options.Effort, Efforts.Contains) });
        if (options.Mode != null) args.AddRange(new[] { "--permission-mode", Checked(options.Mode, Modes.Contains) });
        if (options.Browser) args.Add("--chrome");
    }

    public static bool IsModelName(string value) =>
        value.Length > 0 && value.Length <= 100 && value[0] != '-'
        && value.All(c => (c < 128 && char.IsLetterOrDigit(c)) || "-._:/[]@".IndexOf(c) >= 0);

    public static string User(
        string text,
        IReadOnlyCollection<ImageAttachment>? images = null,
        string? id = null,
        bool now = false,
        IEnumerable<string?>? before = null
    )
    {
        var content = new JsonArray();
        foreach (var image in images ?? Array.Empty<ImageAttachment>())
            content.Add(new JsonObject
            {
                ["type"] = image.MediaType == "application/pdf" ? "document" : "image",
                ["source"] = new JsonObject { ["type"] = "base64", ["media_type"] = image.MediaType, ["data"] = image.Base64 },
            });
        foreach (var block in before ?? Array.Empty<string>())
            if (block != null) content.Add(new JsonObject { ["type"] = "text", ["text"] = block });
        if (text.Length > 0) content.Add(new JsonObject { ["type"] = "text", ["text"] = text });
        var message = new JsonObject
        {
            ["type"] = "user",
            ["message"] = new JsonObject { ["role"] = "user", ["content"] = content },
        };
        if (id != null) message["uuid"] = Checked(id, SessionStore.IsSessionId);
        if (now) message["priority"] = "now";
        return message.ToJsonString();
    }

    public static string TaskOutput(string id, string task) => Control(id, "get_task_output", "task_id", Checked(task, IsServerName));

    public static string StopTask(string id, string task) => Control(id, "stop_task", "task_id", Checked(task, IsServerName));

    public static string MoveToBackground(string id, string tool) => Control(id, "background_tasks", "tool_use_id", Checked(tool, IsServerName));

    public const string FlaggedDialog = "refusal_fallback_prompt";
    public static readonly IReadOnlyCollection<string> FlaggedChoices = new[] { "retry_fallback", "edit_prompt" };
    private static readonly string[] FormActions = { "accept", "decline", "cancel" };

    public static string Initialize(string id, bool tools, bool saves)
    {
        var request = new JsonObject { ["subtype"] = "initialize", ["supportedDialogKinds"] = new JsonArray(FlaggedDialog) };
        if (tools)
            request["sdkMcpServers"] = new JsonArray(ToolServer.Name);
        if (saves)
            request["hooks"] = new JsonObject
            {
                ["PreToolUse"] = new JsonArray(new JsonObject { ["matcher"] = SaveHook.Matcher, ["hookCallbackIds"] = new JsonArray(SaveHook.Id) }),
            };
        return Request(id, request);
    }

    public static string HookReply(string requestId, string? refusal) =>
        Response(
            new JsonObject
            {
                ["subtype"] = "success",
                ["request_id"] = requestId,
                ["response"] =
                    refusal == null
                        ? new JsonObject()
                        : new JsonObject
                        {
                            ["hookSpecificOutput"] = new JsonObject
                            {
                                ["hookEventName"] = "PreToolUse",
                                ["permissionDecision"] = "deny",
                                ["permissionDecisionReason"] = refusal,
                            },
                        },
            }
        );

    public static string McpReply(string requestId, JsonObject message) =>
        Response(new JsonObject { ["subtype"] = "success", ["request_id"] = requestId, ["response"] = new JsonObject { ["mcp_response"] = message } });

    public static string ToolsChanged(string id)
    {
        var control = new JsonObject
        {
            ["subtype"] = "mcp_message",
            ["server_name"] = ToolServer.Name,
            ["message"] = new JsonObject { ["jsonrpc"] = "2.0", ["method"] = "notifications/tools/list_changed" },
        };
        return new JsonObject
        {
            ["type"] = "control_request",
            ["request_id"] = id,
            ["request"] = control,
        }.ToJsonString();
    }

    public static string Interrupt(string id, bool cancelQueued) => Control(id, "interrupt", "cancel_queued", cancelQueued);

    public static string CancelQueued(string id, string message) =>
        Control(id, "cancel_async_message", "message_uuid", Checked(message, SessionStore.IsSessionId));

    public static string Usage(string id, bool full) => full ? Control(id, "get_usage") : Control(id, "get_usage", "skip_behaviors", true);

    public static string SetUltracode(string id, bool on) =>
        Control(id, "apply_flag_settings", "settings", new JsonObject { ["ultracode"] = on });

    public static string RenameSession(string id, string title) =>
        Request(id, new JsonObject { ["subtype"] = "rename_session", ["title"] = SessionFiles.CleanTitle(title), ["source"] = "host" });

    public static string SideQuestion(string id, string question) => Control(id, "side_question", "question", question);

    public static string RemoteControl(string id, bool on) => Control(id, "remote_control", "enabled", on);

    public static string Settings(string id) => Control(id, "get_settings");

    public static string Context(string id) => Control(id, "get_context_usage");

    public static readonly IReadOnlyCollection<string> Panels = new[]
    {
        "mcp_status",
        "get_hooks_listing",
        "get_memory_dialog",
        "get_sandbox_dialog",
        "get_skills_dialog",
        "get_status",
        "list_permission_rules",
        "get_chrome_dialog",
        "reload_plugins",
    };

    public static string Panel(string id, string subtype) => Control(id, Checked(subtype, Panels.Contains));

    public static string McpReconnect(string id, string server) =>
        Control(id, "mcp_reconnect", "serverName", Checked(server, IsServerName));

    public static string McpToggle(string id, string server, bool on)
    {
        var request = new JsonObject { ["subtype"] = "mcp_toggle", ["serverName"] = Checked(server, IsServerName), ["enabled"] = on };
        return new JsonObject { ["type"] = "control_request", ["request_id"] = id, ["request"] = request }.ToJsonString();
    }

    public static string SetOutputStyle(string id, string style) =>
        Request(
            id,
            new JsonObject
            {
                ["subtype"] = "update_settings",
                ["source"] = "localSettings",
                ["settings"] = new JsonObject { ["outputStyle"] = Checked(style, IsServerName) },
            }
        );

    private static string Request(string id, JsonObject request) =>
        new JsonObject { ["type"] = "control_request", ["request_id"] = id, ["request"] = request }.ToJsonString();

    public static bool IsServerName(string value) => value.Length > 0 && value.Length <= 200 && !value.Any(char.IsControl);

    public static string SetModel(string id, string? model) =>
        Control(id, "set_model", "model", model == null ? null : Checked(model, IsModelName));

    public static string SetMode(string id, string mode) =>
        Control(id, "set_permission_mode", "mode", Checked(mode, Modes.Contains));

    public static string SetEffort(string id, string effort) =>
        Control(id, "apply_flag_settings", "settings", new JsonObject { ["effortLevel"] = Checked(effort, Efforts.Contains) });

    public static string SetFastMode(string id, bool on) =>
        Control(id, "apply_flag_settings", "settings", new JsonObject { ["fastMode"] = on });

    public static string SetSwitchOnFlag(string id, bool on) =>
        Control(id, "apply_flag_settings", "settings", new JsonObject { ["switchModelsOnFlag"] = on });

    public static string ReportCommandChanges(string id) =>
        Control(id, "apply_flag_settings", "settings", new JsonObject { ["bashEditDiffEnabled"] = true });

    public static string RewindFiles(string id, string prompt, bool preview)
    {
        var request = new JsonObject { ["subtype"] = "rewind_files", ["user_message_id"] = Checked(prompt, SessionStore.IsSessionId), ["dry_run"] = preview };
        return new JsonObject { ["type"] = "control_request", ["request_id"] = id, ["request"] = request }.ToJsonString();
    }

    public static string Allow(string requestId, JsonNode input, JsonNode? permissions)
    {
        var answer = new JsonObject { ["behavior"] = "allow", ["updatedInput"] = input.DeepClone() };
        if (permissions != null) answer["updatedPermissions"] = permissions.DeepClone();
        return Response(new JsonObject { ["subtype"] = "success", ["request_id"] = requestId, ["response"] = answer });
    }

    public static string Deny(string requestId, string message, bool interrupt = false) =>
        Response(new JsonObject
        {
            ["subtype"] = "success",
            ["request_id"] = requestId,
            ["response"] = new JsonObject { ["behavior"] = "deny", ["message"] = message, ["interrupt"] = interrupt },
        });

    public static string DialogChoice(string requestId, string? choice) =>
        Response(new JsonObject
        {
            ["subtype"] = "success",
            ["request_id"] = requestId,
            ["response"] = choice == null
                ? new JsonObject { ["behavior"] = "cancelled" }
                : new JsonObject { ["behavior"] = "completed", ["result"] = Checked(choice, FlaggedChoices.Contains) },
        });

    public static string FormAnswer(string requestId, string? action, JsonObject? content)
    {
        var answer = new JsonObject { ["action"] = FormActions.Contains(action) ? action : "cancel" };
        if (action == "accept" && content != null) answer["content"] = content;
        return Response(new JsonObject { ["subtype"] = "success", ["request_id"] = requestId, ["response"] = answer });
    }

    public static string Refuse(string requestId, string error) =>
        Response(new JsonObject { ["subtype"] = "error", ["request_id"] = requestId, ["error"] = error });

    private static string Response(JsonObject response) =>
        new JsonObject { ["type"] = "control_response", ["response"] = response }.ToJsonString();

    private static string Control(string id, string subtype, string? field = null, JsonNode? value = null)
    {
        var request = new JsonObject { ["subtype"] = subtype };
        if (field != null) request[field] = value;
        return new JsonObject { ["type"] = "control_request", ["request_id"] = id, ["request"] = request }.ToJsonString();
    }

    private static string Checked(string value, Func<string, bool> valid) =>
        valid(value) ? value : throw new ArgumentException($"Unexpected value: {value}");
}
