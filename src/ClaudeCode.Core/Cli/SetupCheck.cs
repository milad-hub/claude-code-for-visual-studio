using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core;

public sealed class SetupCheck
{
    private const int LongestProblem = 300;
    private static readonly Regex Number = new Regex(@"\A\d+\.\d+\.\d+", RegexOptions.CultureInvariant);
    private static readonly Regex KeyName = new Regex(@"\A[\w /-]{1,60}\z", RegexOptions.CultureInvariant);
    private readonly Func<IReadOnlyList<string>> installs;
    private readonly Func<string?> git;
    private readonly Func<string, string, string> run;
    private readonly Func<DateTimeOffset> now;

    public SetupCheck(
        Func<IReadOnlyList<string>>? installs = null,
        Func<string?>? git = null,
        Func<string, string, string>? run = null,
        Func<DateTimeOffset>? now = null
    )
    {
        this.installs = installs ?? ClaudeLocator.All;
        this.git = git ?? ClaudeLocator.FindGit;
        this.run = run ?? ((executable, arguments) => ClaudeCommand.Run(executable, arguments, Path.GetDirectoryName(executable)!, 15000, anyExit: true));
        this.now = now ?? (() => DateTimeOffset.UtcNow);
    }

    public JsonObject Look()
    {
        var found = installs();
        var answer = new JsonObject
        {
            ["kind"] = "setup",
            ["claude"] = found.Count > 0 ? found[0] : null,
            ["others"] = new JsonArray(found.Skip(1).Select(path => (JsonNode)path).ToArray()),
            ["git"] = git() != null,
        };
        if (found.Count == 0) return answer;
        try
        {
            var said = run(found[0], "--version").Trim();
            if (Number.Match(said) is { Success: true } version) answer["version"] = version.Value;
            else answer["problem"] = said.Length > LongestProblem ? said.Substring(0, LongestProblem) : said;
            if (answer["version"] != null) AddSignIn(answer, run(found[0], "auth status --json"));
        }
        catch (Exception error) when (error is IOException or Win32Exception or InvalidOperationException)
        {
            answer["problem"] = error.Message;
        }
        return answer;
    }

    private void AddSignIn(JsonObject answer, string said)
    {
        if (!(Parse(said) is { } status) || !(status["loggedIn"] is JsonValue value) || !value.TryGetValue<bool>(out var signedIn)) return;
        answer["signedIn"] = signedIn;
        var hasPlan = status["storedClaudeAiLogin"] is JsonValue stored && stored.TryGetValue<bool>(out var kept) && kept;
        if (hasPlan && Text(status, "apiKeySource") is { } key && KeyName.IsMatch(key)) answer["key"] = key;
        if (DateTimeOffset.TryParse(Text(status, "loginExpiresAt"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var ends))
            answer["days"] = (int)Math.Floor((ends - now()).TotalDays);
    }

    private static JsonObject? Parse(string text)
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

    private static string? Text(JsonObject from, string name) =>
        from[name] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}
