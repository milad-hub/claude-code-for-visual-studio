using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public static class ClaudeCommand
{
    public const string ListPlugins = "plugin list --json";

    public static bool IsPluginId(string value) =>
        value.Length > 0 && value.Length <= 200 && value[0] != '-'
        && value.All(c => (c < 128 && char.IsLetterOrDigit(c)) || "-._@:/".IndexOf(c) >= 0);

    public static readonly IReadOnlyCollection<string> Scopes = new[] { "user", "project", "local" };

    public static string SetPlugin(string id, string scope, bool on) =>
        IsPluginId(id) && Scopes.Contains(scope)
            ? $"plugin {(on ? "enable" : "disable")} --scope {scope} {id}"
            : throw new ArgumentException($"Unexpected value: {id}");

    public const string ListAvailable = "plugin list --json --available";
    public const string ListMarketplaces = "plugin marketplace list --json";

    public static bool IsMarketplaceSource(string value) =>
        value.Length > 0 && value.Length <= 500 && value[0] != '-' && !value.EndsWith("\\", StringComparison.Ordinal)
        && value.All(c => char.IsLetterOrDigit(c) || "-._@:/\\~#+ ".IndexOf(c) >= 0);

    public static string PluginChange(string action, string id, string scope)
    {
        switch (action)
        {
            case "enable":
            case "disable": return SetPlugin(id, scope, action == "enable");
            case "install":
            case "uninstall":
            case "update":
                return IsPluginId(id) && Scopes.Contains(scope)
                    ? $"plugin {action} --scope {scope} {id}"
                    : throw new ArgumentException($"Unexpected value: {id}");
            case "addMarket":
                return IsMarketplaceSource(id)
                    ? $"plugin marketplace add \"{id}\""
                    : throw new ArgumentException("Write a GitHub repository as owner/name, a web address or a folder.");
            case "removeMarket":
            case "refreshMarket":
                return IsPluginId(id)
                    ? $"plugin marketplace {(action == "removeMarket" ? "remove" : "update")} {id}"
                    : throw new ArgumentException($"Unexpected value: {id}");
            default:
                throw new ArgumentException($"Unexpected value: {action}");
        }
    }

    public static string PluginOptions(string id, bool save) =>
        IsPluginId(id) ? $"plugin configure {id} {(save ? "--values-stdin" : "--json")}" : throw new ArgumentException($"Unexpected value: {id}");

    internal static void KillTree(int id)
    {
        try
        {
            var taskkill = Path.Combine(Environment.SystemDirectory, "taskkill.exe");
            var start = new ProcessStartInfo(taskkill, $"/T /F /PID {id}") { UseShellExecute = false, CreateNoWindow = true };
            using (var kill = Process.Start(start))
                kill?.WaitForExit(5000);
        }
        catch (System.ComponentModel.Win32Exception)
        {
        }
    }

    private static void Feed(Stream stdin, string? input)
    {
        try
        {
            using (var writer = new StreamWriter(stdin, new UTF8Encoding(false)))
                if (input != null) writer.Write(input);
        }
        catch (Exception error) when (error is IOException or ObjectDisposedException)
        {
        }
    }

    public static bool IsScript(string executable) => executable.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase);

    public static void OnlyRunFromPath(ProcessStartInfo start) => start.Environment["NoDefaultCurrentDirectoryInExePath"] = "1";

    public static ProcessStartInfo Start(string executable, string arguments, string folder)
    {
        var script = IsScript(executable);
        var start = new ProcessStartInfo
        {
            FileName = script ? Path.Combine(Environment.SystemDirectory, "cmd.exe") : executable,
            Arguments = script ? $"/d /s /c \"\"{executable}\" {arguments}\"" : arguments,
            WorkingDirectory = folder,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
        };
        foreach (var name in new[] { "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SSE_PORT" })
            start.Environment.Remove(name);
        OnlyRunFromPath(start);
        return start;
    }

    public static string Run(string executable, string arguments, string folder, int timeout = 30000, string? input = null, bool anyExit = false)
    {
        var name = Path.GetFileNameWithoutExtension(executable);
        using (var process = Process.Start(Start(executable, arguments, folder)) ?? throw new IOException($"The {name} command did not start."))
        {
            ChildProcessJob.Add(process);
            var output = process.StandardOutput.ReadToEndAsync();
            var errors = process.StandardError.ReadToEndAsync();
            var stdin = process.StandardInput.BaseStream;
            Task.Run(() => Feed(stdin, input));
            if (!process.WaitForExit(timeout))
            {
                KillTree(process.Id);
                throw new IOException($"The {name} command took too long.");
            }
            process.WaitForExit();
            if (!Task.WaitAll(new Task[] { output, errors }, 10000))
                throw new IOException($"The {name} command did not finish its output.");
            if (process.ExitCode != 0 && !(anyExit && output.Result.Trim().Length > 0))
                throw new IOException(errors.Result.Trim().Length > 0 ? errors.Result.Trim() : $"The {name} command failed with exit code {process.ExitCode}.");
            return output.Result;
        }
    }
}
