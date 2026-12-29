using System;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal sealed class Launcher
{
    private readonly Func<string?> folder;
    private readonly Action<string> fail;

    public Launcher(Func<string?> folder, Action<string> fail)
    {
        this.folder = folder;
        this.fail = fail;
    }

    public void OpenTerminal(string? account, string? mcp, bool update)
    {
        if (mcp != null && !McpServers.IsLoginName(mcp))
        {
            fail("Sign in to this server from a terminal with claude mcp login.");
            return;
        }
        var extra = update ? " update" : mcp != null ? $" mcp login \"{mcp}\"" : account == "login" ? " auth login" : account == "logout" ? " auth logout" : "";
        if (Terminal(extra, !update) is { } start) Start(start);
    }

    public void InstallClaude()
    {
        var shell = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
        var start = new ProcessStartInfo(
            Path.Combine(Environment.SystemDirectory, "cmd.exe"),
            $"/d /k {shell} -NoProfile -Command \"irm https://claude.ai/install.ps1 | iex\"")
        {
            WorkingDirectory = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            UseShellExecute = false,
        };
        ClaudeCommand.OnlyRunFromPath(start);
        Start(start);
    }

    public ProcessStartInfo? Terminal(string extra, bool tab, string? from = null)
    {
        var executable = ClaudeLocator.Find();
        var open = from ?? folder();
        if (executable == null || open == null || !Directory.Exists(open))
        {
            fail(executable == null ? "The claude command was not found." : "Open a folder first.");
            return null;
        }
        var terminal = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WindowsApps", "wt.exe");
        if (executable.IndexOfAny(new[] { '"', '%' }) >= 0 || executable.Any(char.IsControl))
        {
            fail("The path of the claude command has characters a terminal cannot run.");
            return null;
        }
        var start = tab && !ClaudeCommand.IsScript(executable) && File.Exists(terminal) && executable.IndexOf(';') < 0
            ? new ProcessStartInfo(terminal, $"new-tab -d . \"{executable}\"{extra}")
            : new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), $"/d /v:off /s /k \"\"{executable}\"{extra}\"");
        start.WorkingDirectory = open;
        start.UseShellExecute = false;
        ClaudeCommand.OnlyRunFromPath(start);
        return start;
    }

    public void Start(ProcessStartInfo start)
    {
        try
        {
            Process.Start(start)?.Dispose();
        }
        catch (Win32Exception error)
        {
            fail(error.Message);
        }
    }

    public void OpenLink(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || !new[] { "http", "https", "mailto" }.Contains(uri.Scheme)) return;
        try
        {
            Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true })?.Dispose();
        }
        catch (Win32Exception error)
        {
            fail(error.Message);
        }
    }

    public void Reveal(string file) => Start(Explorer($"/select,\"{file}\""));

    public void OpenFolder(string path)
    {
        try
        {
            var full = Path.GetFullPath(path).TrimEnd('\\');
            var claude = Path.GetFullPath(SessionStore.DefaultConfigFolder()).TrimEnd('\\');
            if (!full.StartsWith(claude + "\\", StringComparison.OrdinalIgnoreCase) && !full.Equals(claude, StringComparison.OrdinalIgnoreCase)) return;
            Directory.CreateDirectory(full);
            Process.Start(Explorer($"\"{full}\""))?.Dispose();
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException or Win32Exception)
        {
            fail(error.Message);
        }
    }

    private static ProcessStartInfo Explorer(string arguments) =>
        new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), arguments) { UseShellExecute = false };
}
