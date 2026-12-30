using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.NetworkInformation;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public sealed class ServerAdviser : Adviser
{
    private const int MostList = 4_000_000;
    private const int MostAnswer = 4_000_000;
    private static readonly TimeSpan ListLimit = TimeSpan.FromSeconds(10);
    private readonly Uri address;
    private readonly string? key;
    private readonly bool own;

    public ServerAdviser(string id, string name, Uri address, string? key = null, bool own = false)
        : base(id, name, $"Goes to {Where(address)}. Gets the question, and your changes for a code review.")
    {
        this.address = address;
        this.key = key;
        this.own = own;
    }

    public override bool ReadsFiles => false;

    public override bool IsInstalled => own || IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(point => point.Port == address.Port);

    public override IReadOnlyList<AdviserModel> Models(string folder, string? chosen = null)
    {
        using (var limit = new CancellationTokenSource(ListLimit))
            try
            {
                return ListAsync(limit.Token).GetAwaiter().GetResult().Select(id => new AdviserModel(id, id, Array.Empty<string>())).ToList();
            }
            catch (OperationCanceledException)
            {
                throw new IOException($"{Name} did not answer in time.");
            }
    }

    public override async Task<string> AskAsync(AdviserQuestion question, Action<string> did, Action<string> said, CancellationToken cancel)
    {
        var body = new JsonObject
        {
            ["model"] = question.Model ?? First(await ListAsync(cancel).ConfigureAwait(false)),
            ["messages"] = new JsonArray { new JsonObject { ["role"] = "user", ["content"] = Content(question) } },
            ["stream"] = true,
        };
        var answer = new StringBuilder();
        await SendAsync(HttpMethod.Post, "chat/completions", body, async reader =>
        {
            while (await reader.ReadLineAsync().ConfigureAwait(false) is { } line)
            {
                var (part, cut) = Part(line);
                if (cut) answer.Append(CutOff);
                if (part.Length == 0) continue;
                answer.Append(part);
                if (answer.Length > MostAnswer) throw new IOException("The answer is too large.");
                said(part);
            }
        }, cancel).ConfigureAwait(false);
        return answer.ToString().Trim() is { Length: > 0 } text ? text : throw new IOException("It gave no answer.");
    }

    private static JsonNode Content(AdviserQuestion question)
    {
        if (question.Pictures.Count == 0) return JsonValue.Create(question.Text);
        var parts = question.Pictures.Select(picture => new JsonObject
        {
            ["type"] = "image_url",
            ["image_url"] = new JsonObject { ["url"] = $"data:{picture.MediaType};base64,{picture.Base64}" },
        });
        return new JsonArray(parts.Prepend(new JsonObject { ["type"] = "text", ["text"] = question.Text }).ToArray<JsonNode>());
    }

    private string First(IReadOnlyList<string> models) => models.Count > 0 ? models[0] : throw new IOException($"{Name} has no model.");

    private async Task<IReadOnlyList<string>> ListAsync(CancellationToken cancel)
    {
        var text = "";
        await SendAsync(HttpMethod.Get, "models", null, async reader =>
        {
            var buffer = new char[MostList];
            text = new string(buffer, 0, await reader.ReadBlockAsync(buffer, 0, buffer.Length).ConfigureAwait(false));
        }, cancel).ConfigureAwait(false);
        var models = Parsed(text)?["data"] as JsonArray ?? throw new IOException($"{address} does not answer in the format of OpenAI.");
        return models.OfType<JsonObject>().Select(model => model["id"]?.ToString() ?? "").Where(ClaudeProtocol.IsModelName).ToList();
    }

    private async Task SendAsync(HttpMethod method, string path, JsonObject? body, Func<StreamReader, Task> read, CancellationToken cancel)
    {
        using (var handler = new HttpClientHandler { AllowAutoRedirect = false, UseProxy = !address.IsLoopback, UseCookies = false })
        using (var client = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan })
        using (var request = new HttpRequestMessage(method, new Uri(address, path)))
        {
            if (body != null) request.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
            if (key != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Secret(key));
            try
            {
                using (var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancel).ConfigureAwait(false))
                using (cancel.Register(response.Dispose))
                using (var stream = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                {
                    if (!response.IsSuccessStatusCode) throw new IOException(await RefusedAsync(response, reader).ConfigureAwait(false));
                    await read(reader).ConfigureAwait(false);
                }
            }
            catch (Exception) when (cancel.IsCancellationRequested)
            {
                throw new OperationCanceledException(cancel);
            }
            catch (HttpRequestException error)
            {
                throw new IOException($"{address} cannot be reached. {error.InnerException?.Message ?? error.Message}", error);
            }
        }
    }

    private static string Where(Uri address) => address.IsLoopback ? "a server on this computer" : address.Host;

    private static string Secret(string variable) =>
        Environment.GetEnvironmentVariable(variable) is { Length: > 0 } value && value.All(c => c is > ' ' and < (char)127)
            ? value
            : throw new IOException($"The environment variable {variable} has no usable key. Set it and start Visual Studio again.");

    private static async Task<string> RefusedAsync(HttpResponseMessage response, StreamReader reader)
    {
        var buffer = new char[4000];
        var text = new string(buffer, 0, await reader.ReadBlockAsync(buffer, 0, buffer.Length).ConfigureAwait(false));
        return Said(Parsed(text)) ?? $"The server answered {(int)response.StatusCode} {response.ReasonPhrase}.";
    }

    private static (string Text, bool Cut) Part(string line)
    {
        if (!line.StartsWith("data:", StringComparison.Ordinal) || !(Parsed(line.Substring(5)) is { } data)) return ("", false);
        if (Said(data) is { } problem) throw new IOException(problem);
        var choice = (data["choices"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault();
        return (choice?["delta"]?["content"]?.ToString() ?? "", choice?["finish_reason"]?.ToString() == "length");
    }

    private static string? Said(JsonObject? data) => data?["error"] is JsonObject error ? error["message"]?.ToString() : data?["error"]?.ToString();

    private static JsonObject? Parsed(string text)
    {
        try
        {
            return JsonNode.Parse(text) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
