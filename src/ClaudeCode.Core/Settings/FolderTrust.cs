using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;

namespace ClaudeCode.Core;

public sealed class FolderTrust
{
    private static readonly HashSet<string> AlwaysAllowed = new HashSet<string>
    {
        "ready", "trust", "chooseFolder", "moveChat", "attention", "dictate", "interrupt",
        "openLink", "openFolder", "openClaudeFile", "attach", "closePreview", "checkUpdate",
    };
    private readonly string accountFile;
    private readonly string ownFile;

    public FolderTrust(string? accountFile = null, string? ownFile = null)
    {
        this.accountFile = accountFile ?? DefaultAccountFile();
        this.ownFile = ownFile ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClaudeCodeUnofficial", "trusted-folders.txt");
    }

    public static bool IsNeededFor(string? command) => command == null || !AlwaysAllowed.Contains(command);

    public bool IsTrusted(string folder) => TrustedByClaude(folder) || TrustedHere(folder);

    public void Trust(string folder)
    {
        if (TrustedHere(folder)) return;
        Directory.CreateDirectory(Path.GetDirectoryName(ownFile)!);
        File.AppendAllLines(ownFile, new[] { Normalize(folder) });
    }

    internal static string DefaultAccountFile()
    {
        var custom = Environment.GetEnvironmentVariable("CLAUDE_CONFIG_DIR");
        return Path.Combine(string.IsNullOrEmpty(custom) ? Environment.GetFolderPath(Environment.SpecialFolder.UserProfile) : custom!, ".claude.json");
    }

    private static string Normalize(string folder) =>
        Path.GetFullPath(folder).Replace('/', '\\').TrimEnd('\\').ToLowerInvariant();

    private bool TrustedHere(string folder)
    {
        try
        {
            return File.Exists(ownFile) && File.ReadAllLines(ownFile).Contains(Normalize(folder));
        }
        catch (IOException)
        {
            return false;
        }
    }

    private bool TrustedByClaude(string folder)
    {
        try
        {
            using (var document = JsonDocument.Parse(File.ReadAllText(accountFile)))
                return document.RootElement.TryGetProperty("projects", out var projects)
                    && projects.ValueKind == JsonValueKind.Object
                    && projects.EnumerateObject().Any(p =>
                        Path.IsPathRooted(p.Name)
                        && Normalize(p.Name) == Normalize(folder)
                        && p.Value.ValueKind == JsonValueKind.Object
                        && p.Value.TryGetProperty("hasTrustDialogAccepted", out var accepted)
                        && accepted.ValueKind == JsonValueKind.True);
        }
        catch (Exception error) when (error is IOException || error is JsonException || error is UnauthorizedAccessException || error is ArgumentException || error is NotSupportedException)
        {
            return false;
        }
    }
}
