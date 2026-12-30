using System;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core;

public sealed class AdviserProblem
{
    public const string Slow = "slow";
    private const string Busy = "busy";
    private const string Network = "network";
    private const string Other = "other";
    private const int Deepest = 3;

    private static readonly (string Kind, Regex Signs, string Text)[] Known =
    {
        ("signIn", Signs("no usable key"), ""),
        (
            "picture",
            Signs(
                @"(?:image|vision|picture).{0,60}(?:\bnot\b|unsupported|only|missing)"
                + @"|(?:not support|unsupported|missing|no support).{0,40}(?:image|vision|picture)"
            ),
            "This model cannot take pictures."
        ),
        (
            "effort",
            Signs(@"effort.{0,60}(?:invalid|not |unsupported)|(?:invalid|unsupported).{0,40}effort"),
            "This model does not take the chosen effort level."
        ),
        (
            "long",
            Signs(@"context.?(?:length|window|size)|(?:prompt|input|request|question).{0,30}too (?:long|large)|too many tokens|maximum.{0,20}tokens|\b413\b"),
            "The question is too long for this model."
        ),
        (
            "limit",
            Signs(
                @"rate.?limit|usage.?limit|hit your.{0,20}limit|quota|too many requests"
                + @"|insufficient.{0,12}(?:credit|balance|fund)|billing|payment required|\b(?:402|429)\b"
            ),
            "The limit of your plan or account at {0} is reached."
        ),
        (
            "model",
            Signs(
                @"model.{0,80}(?:not (?:found|supported|available|exist|have access)|not exist|unknown|invalid|no access|deprecated|retired)"
                + @"|(?:unknown|invalid|no such|selected) model|does not offer|has no model"
            ),
            "This model cannot be used with your account at {0}."
        ),
        (
            "signIn",
            Signs(
                @"not (?:logged|signed) in|\b(?:log|sign) ?in\b|authenticat|unauthori[sz]ed|\b401\b|\b403\b|api.?key|credentials"
                + @"|token.{0,20}(?:expired|invalid)|no usable key"
            ),
            "{0} needs you to sign in. Do that once in a terminal, then try again."
        ),
        (
            Network,
            Signs(
                @"ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|getaddrinfo|network|cannot be reached|(?:could|can) ?not connect|connection"
                + @"|disconnected|timed? ?out|certificate|\bdns\b|\bproxy\b"
            ),
            "{0} cannot be reached. Is it running, and are you online?"
        ),
        (
            Busy,
            Signs(@"overloaded|at capacity|unavailable|internal (?:server )?error|bad gateway|\b5(?:00|02|03|04|29)\b"),
            "The service behind {0} has a problem now."
        ),
    };

    private static readonly Regex Labels = new Regex(@"\A(?:\[[^\]]+\]\s*)+", RegexOptions.CultureInvariant);

    private AdviserProblem(string kind, string text, string detail)
    {
        Kind = kind;
        Text = text;
        Detail = detail;
    }

    public string Kind { get; }
    public string Text { get; }
    public string Detail { get; }
    public bool MayPass => Kind is Busy or Network;

    public static AdviserProblem Of(string name, string problem)
    {
        var said = Line(Inside(problem, 0));
        var detail = AdviserProcess.Clean(Labels.Replace(said, ""));
        if (detail.Length == 0) detail = "It stopped without saying why.";
        var (kind, _, text) = Known.FirstOrDefault(known => known.Signs.IsMatch(said));
        return string.IsNullOrEmpty(text)
            ? new AdviserProblem(kind ?? Other, detail, "")
            : new AdviserProblem(kind, string.Format(null, text, name), detail);
    }

    public static AdviserProblem Late(string text) => new AdviserProblem(Slow, text, "");

    private static Regex Signs(string pattern) => new Regex(pattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    private static string Line(string text)
    {
        var lines = text.Split('\n').Select(line => line.Trim()).ToList();
        return lines.LastOrDefault(line => line.StartsWith("error:", StringComparison.OrdinalIgnoreCase)) is { } error ? error.Substring(6).Trim() : text;
    }

    private static string Inside(string text, int depth)
    {
        var from = text.IndexOf('{');
        var to = text.LastIndexOf('}') + 1;
        if (from < 0 || to < from || depth == Deepest) return text;
        try
        {
            var given = JsonNode.Parse(text.Substring(from, to - from));
            var said = given?["error"] is JsonObject error ? error["message"] : given?["message"] ?? given?["error"];
            return said == null ? text : Inside(said.ToString(), depth + 1);
        }
        catch (Exception error) when (error is JsonException or ArgumentException)
        {
            return text;
        }
    }
}
