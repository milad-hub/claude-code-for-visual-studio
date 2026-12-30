using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public sealed class CodexAdviser : LineAdviser
{
    private static readonly TimeSpan ListLimit = TimeSpan.FromSeconds(20);
    private static readonly Regex Shell = new Regex(
        @"\A""?[^""]*\\(?:pwsh|powershell|cmd)\.exe""?\s+(?:-NoProfile\s+)?(?:-Command|/c)\s+",
        RegexOptions.IgnoreCase
    );

    public CodexAdviser(Func<string?>? locate = null) : base(
        "codex",
        "Codex",
        "Goes to OpenAI. Can read any file on this computer, changes nothing.",
        locate ?? (() => ClaudeLocator.FindTool("codex")))
    {
    }

    public override IReadOnlyList<AdviserModel> Models(string folder, string? chosen = null)
    {
        var models = new List<AdviserModel>();
        AdviserProcess? server = null;
        void Ask(int id, string method, JsonObject about) =>
            server!.Send(new JsonObject { ["id"] = id, ["method"] = method, ["params"] = about }.ToJsonString());
        void Read(string line)
        {
            if (line[0] != '{' || !(JsonNode.Parse(line) is JsonObject answer) || !(answer["id"] is JsonValue id)) return;
            if (id.ToString() == "1")
            {
                server!.Send("""{"method":"initialized"}""");
                Ask(2, "model/list", new JsonObject());
            }
            else if (id.ToString() == "2")
            {
                foreach (var model in (answer["result"]?["data"] as JsonArray ?? new JsonArray()).OfType<JsonObject>()) Add(models, model);
                server!.EndInput();
            }
        }

        using (var limit = new CancellationTokenSource(ListLimit))
        using (server = new AdviserProcess(Executable, "app-server", folder, Read))
        {
            var about = new JsonObject { ["clientInfo"] = new JsonObject { ["name"] = "claude-code-unofficial", ["version"] = "1" } };
            Ask(1, "initialize", about);
            try
            {
                var problem = server.EndedAsync(limit.Token).GetAwaiter().GetResult();
                if (models.Count == 0) throw new IOException(problem ?? "Codex listed no models.");
            }
            catch (OperationCanceledException) when (models.Count > 0)
            {
            }
            catch (OperationCanceledException)
            {
                throw new IOException("Codex did not list its models in time.");
            }
        }
        return models;
    }

    public override async Task<string> AskAsync(AdviserQuestion question, Action<string> did, Action<string> said, CancellationToken cancel)
    {
        if (question.Pictures.Count == 0) return await base.AskAsync(question, did, said, cancel).ConfigureAwait(false);
        var place = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), $"claude-code-{Guid.NewGuid():N}")).FullName;
        try
        {
            question.PictureFiles = question.Pictures.Select((picture, i) => Saved(picture, Path.Combine(place, $"{i + 1}"))).ToList();
            return await base.AskAsync(question, did, said, cancel).ConfigureAwait(false);
        }
        finally
        {
            Remove(place);
        }
    }

    private static void Remove(string place)
    {
        try
        {
            Directory.Delete(place, true);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
        }
    }

    private static string Saved(ImageAttachment picture, string name)
    {
        var file = $"{name}.{picture.MediaType.Substring("image/".Length)}";
        File.WriteAllBytes(file, Convert.FromBase64String(picture.Base64));
        return file;
    }

    protected override string Arguments(AdviserQuestion question) => Words(new[]
    {
        "exec --sandbox read-only --ephemeral --ignore-user-config --skip-git-repo-check --json --color never",
        "-c approval_policy=never -c windows.sandbox=unelevated",
        question.Web ? "--web-search live" : null,
        question.Model == null ? null : $"--model {question.Model}",
        question.Effort == null ? null : $"--effort {question.Effort}",
        question.PictureFiles.Count == 0 ? null : string.Join(" ", question.PictureFiles.Select(file => $"\"--image={file}\"")),
        "-",
    });

    private protected override void Understand(JsonObject message, Heard heard)
    {
        var item = message["item"] as JsonObject ?? new JsonObject();
        switch ($"{message["type"]} {item["type"]}".Trim())
        {
            case "item.started command_execution":
                heard.Step(Shell.Replace(item["command"]?.ToString() ?? "", ""));
                break;
            case "item.completed web_search":
                heard.Step($"Search the web: {item["query"]}");
                break;
            case "item.completed agent_message":
                heard.Answer = item["text"]?.ToString() ?? "";
                heard.Text(heard.Answer + "\n\n");
                break;
            case "error":
                heard.Warning = message["message"]?.ToString();
                break;
            case "turn.failed":
                heard.Problem = message["error"]?["message"]?.ToString() ?? "The request failed.";
                break;
        }
    }

    private static void Add(List<AdviserModel> models, JsonObject model)
    {
        if (model["hidden"]?.ToString() == "true" || !(model["id"]?.ToString() is { } id) || !ClaudeProtocol.IsModelName(id)) return;
        var efforts = (model["supportedReasoningEfforts"] as JsonArray ?? new JsonArray())
            .Select(effort => effort?["reasoningEffort"]?.ToString()).OfType<string>().ToList();
        models.Add(new AdviserModel(id, model["displayName"]?.ToString() ?? id, efforts));
    }
}
