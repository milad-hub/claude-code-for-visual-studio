using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public sealed class AcpAdviser : Adviser
{
    private const int FewModels = 30;
    private static readonly TimeSpan ListLimit = TimeSpan.FromSeconds(30);
    private static readonly string[] ReadingModes = { "plan", "ask", "read-only", "readonly", "architect", "chat" };
    private readonly Func<string?> locate;
    private readonly string arguments;

    public AcpAdviser(string id, string name, string arguments, Func<string?>? locate = null)
        : base(id, name, $"Goes to the provider you set in {name}. Runs in its read-only mode.")
    {
        this.arguments = arguments;
        this.locate = locate ?? (() => ClaudeLocator.FindTool(id));
    }

    public bool Guarded { get; set; }
    public IDictionary<string, string> Variables { get; } = new Dictionary<string, string>();

    public override bool IsInstalled => locate() != null;

    public override IReadOnlyList<AdviserModel> Models(string folder, string? chosen = null)
    {
        using (var limit = new CancellationTokenSource(ListLimit))
        using (var talk = Start(folder, _ => { }, _ => { }))
        {
            try
            {
                return ListAsync(talk, folder, chosen, limit.Token).GetAwaiter().GetResult();
            }
            catch (OperationCanceledException)
            {
                throw new IOException($"{Name} did not list its models in time.");
            }
        }
    }

    public override async Task<string> AskAsync(AdviserQuestion question, Action<string> did, Action<string> said, CancellationToken cancel)
    {
        using (var talk = Start(question.Folder, did, said))
        {
            var options = await OpenAsync(talk, question.Folder, cancel).ConfigureAwait(false);
            await OnlyReadAsync(options, cancel).ConfigureAwait(false);
            if (question.Model != null) await options.ChooseAsync("model", question.Model, cancel).ConfigureAwait(false);
            if (question.Effort != null) await options.ChooseAsync("thought_level", question.Effort, cancel).ConfigureAwait(false);
            var prompt = new JsonArray { new JsonObject { ["type"] = "text", ["text"] = question.Text } };
            if (talk.SeesPictures)
                foreach (var picture in question.Pictures)
                    prompt.Add(new JsonObject { ["type"] = "image", ["mimeType"] = picture.MediaType, ["data"] = picture.Base64 });
            else if (question.Pictures.Count > 0) did(NoPictures);
            var about = new JsonObject { ["sessionId"] = options.Session, ["prompt"] = prompt };
            var end = await talk.AskAsync("session/prompt", about, cancel).ConfigureAwait(false);
            var full = end["stopReason"]?.ToString() != "max_tokens";
            if (talk.Answer.Trim() is { Length: > 0 } answer) return full ? answer : answer + CutOff;
            throw new IOException(end["stopReason"]?.ToString() == "refusal" ? "It refused to answer." : "It gave no answer.");
        }
    }

    private static async Task<IReadOnlyList<AdviserModel>> ListAsync(AcpTalk talk, string folder, string? chosen, CancellationToken cancel)
    {
        var options = await OpenAsync(talk, folder, cancel).ConfigureAwait(false);
        var models = new List<AdviserModel>();
        var offered = options.Of("model").Where(model => ClaudeProtocol.IsModelName(model.Id)).ToList();
        foreach (var (id, name) in offered)
        {
            var asks = options.Changes && (offered.Count <= FewModels || id == chosen);
            if (asks) await options.ChooseAsync("model", id, cancel).ConfigureAwait(false);
            models.Add(new AdviserModel(id, name, asks || !options.Changes ? Efforts(options) : null));
        }
        return models;
    }

    private static IReadOnlyList<string> Efforts(AcpOptions options) =>
        options.Of("thought_level").Select(effort => effort.Id).Where(id => id != "default" && ConsultChoice.IsEffort(id)).ToList();

    private static async Task<AcpOptions> OpenAsync(AcpTalk talk, string folder, CancellationToken cancel)
    {
        var client = new JsonObject
        {
            ["protocolVersion"] = 1,
            ["clientInfo"] = new JsonObject { ["name"] = "claude-code-unofficial", ["version"] = "1" },
            ["clientCapabilities"] = new JsonObject { ["fs"] = new JsonObject { ["readTextFile"] = false, ["writeTextFile"] = false }, ["terminal"] = false },
        };
        var agent = await talk.AskAsync("initialize", client, cancel).ConfigureAwait(false);
        talk.SeesPictures = agent["agentCapabilities"]?["promptCapabilities"]?["image"]?.ToString() == "true";
        var place = new JsonObject { ["cwd"] = folder, ["mcpServers"] = new JsonArray() };
        return new AcpOptions(talk, await talk.AskAsync("session/new", place, cancel).ConfigureAwait(false));
    }

    private async Task OnlyReadAsync(AcpOptions options, CancellationToken cancel)
    {
        var modes = options.Of("mode");
        var reading = ReadingModes.Select(name => modes.FirstOrDefault(mode => IsMode(mode.Id, name)).Id).FirstOrDefault(id => id != null);
        if (reading != null) await options.ChooseAsync("mode", reading, cancel).ConfigureAwait(false);
        else if (!Guarded) throw new IOException($"{Name} offers no read-only mode here, so it was not asked.");
    }

    private static bool IsMode(string id, string name) => string.Equals(id.Substring(id.LastIndexOf('#') + 1), name, StringComparison.OrdinalIgnoreCase);

    private AcpTalk Start(string folder, Action<string> did, Action<string> said) =>
        new AcpTalk(Name, locate() ?? throw new IOException($"{Name} was not found."), arguments, folder, Variables, did, said);
}
