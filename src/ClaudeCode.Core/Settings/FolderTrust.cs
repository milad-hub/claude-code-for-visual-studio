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
        "ready", "trust", "chooseFolder", "leaveWorktree", "moveChat", "attention", "dictate", "interrupt",
        "openLink", "openFolder", "openClaudeFile", "attach", "closePreview", "checkUpdate", "checkSetup", "chatState", "textSize",
    };
    private readonly string accountFile;
    private readonly string ownFile;
    private volatile Accepted? accepted;

    public FolderTrust(string? accountFile = null, string? ownFile = null)
    {
        this.accountFile = accountFile ?? DefaultAccountFile();
        this.ownFile = ownFile
            ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClaudeCodeUnofficial", "trusted-folders.txt");
    }

    public static bool IsNeededFor(string? command) => command == null || !AlwaysAllowed.Contains(command);

    public bool IsTrusted(string folder) => Accepts(folder) || Worktrees.NameOf(folder) != null && Accepts(Worktrees.Repository(folder));

    private bool Accepts(string folder) => TrustedByClaude(folder) || TrustedHere(folder);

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
            var version = SessionStore.Version(new FileInfo(accountFile));
            var known = accepted;
            if (known?.Version != version) accepted = known = new Accepted(version, ReadAccepted());
            return known.Folders.Contains(Normalize(folder));
        }
        catch (Exception error) when (error is IOException or JsonException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            return false;
        }
    }

    private HashSet<string> ReadAccepted()
    {
        using (var document = JsonDocument.Parse(File.ReadAllText(accountFile)))
        {
            if (!document.RootElement.TryGetProperty("projects", out var projects) || projects.ValueKind != JsonValueKind.Object) return new HashSet<string>();
            return new HashSet<string>(projects.EnumerateObject()
                .Where(p => Path.IsPathRooted(p.Name) && JsonFields.Flag(p.Value, "hasTrustDialogAccepted") == true)
                .Select(p => Normalize(p.Name)));
        }
    }

    private sealed class Accepted
    {
        public Accepted(string version, HashSet<string> folders)
        {
            Version = version;
            Folders = folders;
        }

        public string Version { get; }
        public HashSet<string> Folders { get; }
    }
}
