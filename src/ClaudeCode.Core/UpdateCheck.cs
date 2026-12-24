using System;
using System.ComponentModel;
using System.IO;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace ClaudeCode.Core
{
    public sealed class UpdateCheck
    {
        private const string Source = "https://registry.npmjs.org/-/package/@anthropic-ai/claude-code/dist-tags";
        private static readonly TimeSpan Every = TimeSpan.FromHours(24);
        private static readonly TimeSpan Retry = TimeSpan.FromHours(1);
        private static readonly Regex Number = new Regex(@"\A\d{1,9}\.\d{1,9}\.\d{1,9}(?=\s|\z)", RegexOptions.CultureInvariant);
        private static readonly JsonDocumentOptions Relaxed = new JsonDocumentOptions { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };
        private static readonly object Gate = new object();
        private readonly string cacheFile;
        private readonly string settingsFile;
        private readonly Func<string> fetch;
        private readonly Func<string, string> installed;
        private readonly Func<DateTimeOffset> now;
        private readonly Func<string, string?> environment;

        public UpdateCheck(string? cacheFile = null, string? configFolder = null, Func<string>? fetch = null, Func<string, string>? installed = null, Func<DateTimeOffset>? now = null, Func<string, string?>? environment = null)
        {
            this.cacheFile = cacheFile ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClaudeCodeUnofficial", "update-check.json");
            settingsFile = Path.Combine(configFolder ?? SessionStore.DefaultConfigFolder(), "settings.json");
            this.fetch = fetch ?? Download;
            this.installed = installed ?? (executable => ClaudeCommand.Run(executable, "--version", Path.GetDirectoryName(executable)!, 15000));
            this.now = now ?? (() => DateTimeOffset.UtcNow);
            this.environment = environment ?? Environment.GetEnvironmentVariable;
        }

        public (string Current, string? Newer)? Check(string executable)
        {
            try
            {
                var settings = Read(settingsFile);
                if (IsSet("DISABLE_UPDATES", settings) || IsSet("CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC", settings)) return null;
                var offered = Offered(Text(settings, "autoUpdatesChannel") == "stable" ? "stable" : "latest");
                var current = Number.Match(installed(executable).Trim());
                if (offered == null || !current.Success) return null;
                return (current.Value, Version.Parse(offered) > Version.Parse(current.Value) ? offered : null);
            }
            catch (Exception error) when (IsExpected(error))
            {
                return null;
            }
        }

        private string? Offered(string channel)
        {
            lock (Gate)
            {
                var cache = Read(cacheFile);
                var time = now();
                var due = cache?["next"] is JsonValue value && value.TryGetValue<long>(out var next) ? DateTimeOffset.FromUnixTimeSeconds(Math.Max(0, Math.Min(next, 253402300799))) : DateTimeOffset.MinValue;
                if (time >= due || due - time > Every)
                {
                    var wait = Every;
                    try
                    {
                        cache = JsonNode.Parse(fetch()) as JsonObject ?? throw new JsonException();
                    }
                    catch (Exception error) when (IsExpected(error))
                    {
                        wait = Retry;
                    }
                    cache = new JsonObject { ["next"] = (time + wait).ToUnixTimeSeconds(), ["stable"] = Tag(cache, "stable"), ["latest"] = Tag(cache, "latest") };
                    Directory.CreateDirectory(Path.GetDirectoryName(cacheFile)!);
                    File.WriteAllText(cacheFile, cache.ToJsonString());
                }
                return Tag(cache, channel);
            }
        }

        private static string? Tag(JsonObject? from, string channel) =>
            Text(from, channel) is { } text && Number.Match(text) is { Success: true } match && match.Length == text.Length ? text : null;

        private bool IsSet(string name, JsonObject? settings)
        {
            var value = environment(name);
            if (string.IsNullOrEmpty(value)) value = (settings?["env"] as JsonObject)?[name]?.ToString();
            return !string.IsNullOrEmpty(value) && value != "0" && !string.Equals(value, "false", StringComparison.OrdinalIgnoreCase);
        }

        private static JsonObject? Read(string file)
        {
            try
            {
                return File.Exists(file) ? JsonNode.Parse(File.ReadAllText(file), null, Relaxed) as JsonObject : null;
            }
            catch (JsonException)
            {
                return null;
            }
        }

        private static string? Text(JsonObject? from, string name) =>
            from?[name] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

        private static string Download()
        {
            using (var client = new HttpClient { Timeout = TimeSpan.FromSeconds(10), MaxResponseContentBufferSize = 65536 })
                return Task.Run(() => client.GetStringAsync(Source)).GetAwaiter().GetResult();
        }

        private static bool IsExpected(Exception error) =>
            error is HttpRequestException || error is OperationCanceledException || error is IOException || error is UnauthorizedAccessException || error is JsonException || error is InvalidOperationException || error is ArgumentException || error is Win32Exception;
    }
}
