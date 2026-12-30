using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;

namespace ClaudeCode.Core;

public sealed class ClaudeAdviser : LineAdviser
{
    private const string Reading = "Read,Grep,Glob";
    private const string Searching = "WebSearch,WebFetch";
    private static readonly string[] Telling = { "file_path", "pattern", "query", "url", "path" };

    public ClaudeAdviser(Func<string?> locate) : base(
        "claude",
        "Claude",
        "A second Claude on your account. Reads this folder, changes nothing.",
        locate)
    {
    }

    public override IReadOnlyList<AdviserModel> Models(string folder, string? chosen = null) => Array.Empty<AdviserModel>();

    protected override string Input(AdviserQuestion question) =>
        question.Pictures.Count == 0 ? question.Text : ClaudeProtocol.User(question.Text, question.Pictures);

    protected override string Arguments(AdviserQuestion question) => Words(new[]
    {
        "-p --output-format stream-json --include-partial-messages --verbose --no-session-persistence --safe-mode --permission-mode default",
        question.Pictures.Count == 0 ? null : "--input-format stream-json",
        question.Web ? $"--tools {Searching} --allowedTools {Searching}" : $"--tools {Reading}",
        question.Model == null ? null : $"--model {question.Model}",
        question.Effort == null ? null : $"--effort {question.Effort}",
    });

    private protected override void Understand(JsonObject message, Heard heard)
    {
        switch (message["type"]?.ToString())
        {
            case "stream_event":
                if (message["event"]?["delta"] is JsonObject delta && delta["type"]?.ToString() == "text_delta") heard.Text(delta["text"]?.ToString() ?? "");
                break;
            case "assistant":
                var parts = message["message"]?["content"] as JsonArray ?? new JsonArray();
                foreach (var part in parts.OfType<JsonObject>().Where(p => p["type"]?.ToString() == "tool_use")) heard.Step(Said(part));
                break;
            case "result":
                var text = message["result"]?.ToString() ?? "";
                var errors = string.Join(" ", (message["errors"] as JsonArray ?? new JsonArray()).Select(error => error?.ToString()));
                if (message["is_error"]?.ToString() == "true" || text.Length == 0)
                    heard.Problem = new[] { text, errors, "It gave no answer." }.First(said => said.Length > 0);
                else heard.Answer = message["stop_reason"]?.ToString() == "max_tokens" ? text + CutOff : text;
                break;
        }
    }

    private static string Said(JsonObject tool)
    {
        var input = tool["input"] as JsonObject;
        var about = Telling.Select(name => input?[name]?.ToString()).FirstOrDefault(value => !string.IsNullOrEmpty(value));
        return $"{tool["name"]} {about}".Trim();
    }
}
