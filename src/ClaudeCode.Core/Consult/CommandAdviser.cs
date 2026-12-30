using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public sealed class CommandAdviser : Adviser
{
    private static readonly Regex Colors = new Regex("\u001b\\[[0-9;?]*[ -/]*[@-~]", RegexOptions.CultureInvariant);
    private readonly string executable;
    private readonly string arguments;

    public CommandAdviser(string id, string name, string executable, string arguments)
        : base(id, name, $"Runs your command {Path.GetFileName(executable)}. It gets the question, and your changes for a code review.")
    {
        this.executable = executable;
        this.arguments = arguments;
    }

    public override bool ReadsFiles => false;

    public override bool SeesPictures => false;

    public override bool IsInstalled => Locate(executable) != null;

    public override IReadOnlyList<AdviserModel> Models(string folder, string? chosen = null) => Array.Empty<AdviserModel>();

    public override async Task<string> AskAsync(AdviserQuestion question, Action<string> did, Action<string> said, CancellationToken cancel)
    {
        var answer = new StringBuilder();
        void Read(string line)
        {
            var text = Colors.Replace(line, "") + "\n";
            lock (answer) answer.Append(text);
            said(text);
        }

        var found = Locate(executable) ?? throw new IOException($"{executable} was not found.");
        using (var process = new AdviserProcess(found, arguments, question.Folder, Read))
        {
            process.Send(question.Text);
            process.EndInput();
            if (await process.EndedAsync(cancel).ConfigureAwait(false) is { } problem) throw new IOException(problem);
        }
        lock (answer) return answer.ToString().Trim() is { Length: > 0 } text ? text : throw new IOException("It gave no answer.");
    }

    internal static string? Locate(string executable) =>
        Path.IsPathRooted(executable) ? (File.Exists(executable) ? executable : null) : ClaudeLocator.FindTool(Path.GetFileNameWithoutExtension(executable));
}
