using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

internal sealed class AcpTalk : IDisposable
{
    private const int SignInNeeded = -32000;
    private readonly string name;
    private readonly Action<string> did;
    private readonly Action<string> said;
    private readonly AdviserProcess process;
    private readonly ConcurrentDictionary<string, TaskCompletionSource<JsonObject>> waiting =
        new ConcurrentDictionary<string, TaskCompletionSource<JsonObject>>();
    private readonly StringBuilder answer = new StringBuilder();
    private readonly HashSet<string> told = new HashSet<string>();
    private int asked;

    public AcpTalk(
        string name,
        string executable,
        string arguments,
        string folder,
        IDictionary<string, string> variables,
        Action<string> did,
        Action<string> said
    )
    {
        this.name = name;
        this.did = did;
        this.said = said;
        process = new AdviserProcess(executable, arguments, folder, Read, false, variables);
    }

    public bool SeesPictures { get; set; }

    public string Answer
    {
        get
        {
            lock (answer) return answer.ToString();
        }
    }

    public async Task<JsonObject> AskAsync(string method, JsonObject about, CancellationToken cancel)
    {
        var id = Interlocked.Increment(ref asked);
        var reply = new TaskCompletionSource<JsonObject>(TaskCreationOptions.RunContinuationsAsynchronously);
        waiting[$"{id}"] = reply;
        Send(new JsonObject { ["id"] = id, ["method"] = method, ["params"] = about });
        var ended = process.EndedAsync(cancel);
        if (await Task.WhenAny(reply.Task, ended).ConfigureAwait(false) == reply.Task) return await reply.Task.ConfigureAwait(false);
        throw new IOException(await ended.ConfigureAwait(false) ?? $"{name} ended without an answer.");
    }

    public void Dispose() => process.Dispose();

    private void Send(JsonObject message)
    {
        message["jsonrpc"] = "2.0";
        process.Send(message.ToJsonString());
    }

    private void Read(string line)
    {
        if (line.Length == 0 || line[0] != '{' || !(Parsed(line) is { } message)) return;
        var method = message["method"]?.ToString();
        var id = message["id"];
        if (method == null) Settle(id?.ToString() ?? "", message);
        else if (id != null) Refuse(id, method, message);
        else if (method == "session/update" && message["params"]?["update"] is JsonObject update) Hear(update);
    }

    private void Settle(string id, JsonObject message)
    {
        if (!waiting.TryRemove(id, out var reply)) return;
        if (message["error"] is JsonObject error) reply.TrySetException(new IOException(Problem(error)));
        else reply.TrySetResult(message["result"] as JsonObject ?? new JsonObject());
    }

    private string Problem(JsonObject error)
    {
        var data = error["data"] is JsonObject about ? about["message"] ?? about["details"] : error["data"] as JsonValue;
        var text = $"{error["message"]?.ToString() ?? "The request failed."} {data}".Trim();
        return error["code"]?.ToString() == $"{SignInNeeded}" ? $"Sign in to {name} in a terminal first. {text}" : text;
    }

    private void Refuse(JsonNode id, string method, JsonObject message)
    {
        var answered = new JsonObject { ["id"] = id.DeepClone() };
        if (method == "session/request_permission")
        {
            var options = message["params"]?["options"] as JsonArray ?? new JsonArray();
            var no = options.OfType<JsonObject>().FirstOrDefault(option => option["kind"]?.ToString() == "reject_once")?["optionId"]?.ToString();
            var outcome = no == null
                ? new JsonObject { ["outcome"] = "cancelled" }
                : new JsonObject { ["outcome"] = "selected", ["optionId"] = no };
            answered["result"] = new JsonObject { ["outcome"] = outcome };
        }
        else
        {
            answered["error"] = new JsonObject { ["code"] = -32601, ["message"] = "Not offered here." };
        }
        Send(answered);
    }

    private void Hear(JsonObject update)
    {
        switch (update["sessionUpdate"]?.ToString())
        {
            case "agent_message_chunk":
                Say(update["content"]?["text"]?.ToString() ?? "");
                break;
            case "tool_call":
            case "tool_call_update":
                if (Step(update) is { } step && told.Add($"{update["toolCallId"]}")) did(step);
                break;
        }
    }

    private void Say(string text)
    {
        if (text.Length == 0) return;
        lock (answer) answer.Append(text);
        said(text);
    }

    private static string? Step(JsonObject update)
    {
        var places = update["locations"] as JsonArray ?? new JsonArray();
        var place = places.OfType<JsonObject>().Select(location => location["path"]?.ToString()).FirstOrDefault(path => path != null);
        var input = update["rawInput"] as JsonObject;
        var about = place ?? input?["pattern"]?.ToString() ?? input?["query"]?.ToString();
        var title = update["title"]?.ToString() ?? "";
        if (about == null) return title.Contains(" ") ? title : null;
        return title.Contains(about) ? title : $"{title} {about}".Trim();
    }

    private static JsonObject? Parsed(string line)
    {
        try
        {
            return JsonNode.Parse(line) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
