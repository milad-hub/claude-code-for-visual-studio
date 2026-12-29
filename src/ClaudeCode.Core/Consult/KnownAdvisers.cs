using System;
using System.Collections.Generic;
using System.Linq;

namespace ClaudeCode.Core;

public static class KnownAdvisers
{
    private const string NoWriting = """{"permission":{"edit":"deny","bash":"deny","task":"deny","external_directory":"deny"}}""";

    public static IReadOnlyList<Adviser> All(Func<string?> claude) => new Adviser[]
    {
        new ClaudeAdviser(claude),
        new CodexAdviser(),
        new AcpAdviser("gemini", "Gemini", "--acp --approval-mode plan") { Guarded = true },
        new AcpAdviser("copilot", "GitHub Copilot", "--acp --deny-tool=write --deny-tool=shell") { Guarded = true },
        new AcpAdviser("opencode", "OpenCode", "acp --pure") { Guarded = true, Variables = { ["OPENCODE_CONFIG_CONTENT"] = NoWriting } },
        new AcpAdviser("qwen", "Qwen Code", "--acp --approval-mode plan") { Guarded = true },
        new AcpAdviser("cursor-agent", "Cursor", "acp"),
        new AcpAdviser("grok", "Grok", "agent stdio"),
        new AcpAdviser("kimi", "Kimi", "acp"),
        new AcpAdviser("goose", "Goose", "acp"),
        new AcpAdviser("kilo", "Kilo", "acp"),
        new AcpAdviser("cline", "Cline", "--acp"),
        new AcpAdviser("auggie", "Auggie", "--acp"),
        new AcpAdviser("vibe-acp", "Mistral Vibe", ""),
        new AcpAdviser("kiro-cli", "Kiro", "acp"),
        new AcpAdviser("junie", "Junie", "--acp=true"),
        new ServerAdviser("ollama", "Ollama", new Uri("http://127.0.0.1:11434/v1/")),
        new ServerAdviser("lm-studio", "LM Studio", new Uri("http://127.0.0.1:1234/v1/")),
    };

    public static IReadOnlyList<Adviser> With(Func<string?> claude, OwnAdvisers own) => All(claude).Concat(own.List().Select(OwnAdvisers.Made)).ToList();
}
