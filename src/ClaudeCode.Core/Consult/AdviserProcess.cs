using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

internal sealed class AdviserProcess : IDisposable
{
    private const int LongestProblem = 400;
    private const long MostOutput = 100_000_000;
    private static readonly Regex Secret = new Regex(
        @"(?i)\b(?:sk|pk|ghp|gho|xox[a-z]|AIza)[-_A-Za-z0-9]{12,}|\bbearer\s+\S+|\beyJ[-_A-Za-z0-9.]{20,}|[\w.+-]+@[\w-]+\.[\w.]+"
            + @"|((?:api[_-]?key|token|secret|password)[""']?\s*[:=]\s*)\S+",
        RegexOptions.CultureInvariant
    );
    private static readonly Regex Breaks = new Regex(@"\s+", RegexOptions.CultureInvariant);
    private static readonly string[] OfClaude = { "ANTHROPIC_", "CLAUDE" };
    private readonly ChildProcessJob job = new ChildProcessJob();
    private readonly ClaudeProcess process;
    private readonly TaskCompletionSource<string?> ended = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
    private long received;

    public AdviserProcess(
        string executable,
        string arguments,
        string folder,
        Action<string> line,
        bool isClaude = false,
        IDictionary<string, string>? variables = null
    )
    {
        var start = ClaudeCommand.Start(executable, arguments, folder);
        if (!isClaude)
            foreach (var name in start.Environment.Keys.Where(IsOfClaude).ToList()) start.Environment.Remove(name);
        foreach (var variable in variables ?? new Dictionary<string, string>()) start.Environment[variable.Key] = variable.Value;
        try
        {
            process = new ClaudeProcess(
                start,
                job.Take,
                text => Receive(text, line),
                (code, error) => ended.TrySetResult(code == 0 ? null : Problem(code, error))
            );
        }
        catch (Win32Exception error)
        {
            job.Dispose();
            throw new IOException($"{Path.GetFileNameWithoutExtension(executable)} could not start. {error.Message}", error);
        }
    }

    public static string Clean(string problem)
    {
        var text = Breaks.Replace(Secret.Replace(problem, m => m.Groups[1].Value + "…"), " ").Trim();
        return text.Length > LongestProblem ? text.Substring(0, LongestProblem) + "…" : text;
    }

    public void Send(string line) => process.Send(line);

    public void EndInput() => process.EndInput();

    public async Task<string?> EndedAsync(CancellationToken cancel)
    {
        using (cancel.Register(() => ended.TrySetCanceled()))
            return await ended.Task.ConfigureAwait(false);
    }

    public void Dispose()
    {
        process.Dispose();
        job.Dispose();
    }

    private static bool IsOfClaude(string name) => OfClaude.Any(start => name.StartsWith(start, StringComparison.OrdinalIgnoreCase));

    private static string Problem(int code, string error) => error.Length > 0 ? error : $"It ended with exit code {code}.";

    private void Receive(string text, Action<string> line)
    {
        if (Interlocked.Add(ref received, text.Length) > MostOutput) ended.TrySetException(new IOException("The answer is too large."));
        else line(text);
    }
}
