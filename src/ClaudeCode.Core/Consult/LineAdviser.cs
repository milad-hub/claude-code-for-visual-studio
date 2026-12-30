using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public abstract class LineAdviser : Adviser
{
    private readonly Func<string?> locate;

    protected LineAdviser(string id, string name, string about, Func<string?> locate) : base(id, name, about) => this.locate = locate;

    public override bool IsInstalled => locate() != null;

    protected string Executable => locate() ?? throw new IOException($"{Name} was not found.");

    public override async Task<string> AskAsync(AdviserQuestion question, Action<string> did, Action<string> said, CancellationToken cancel)
    {
        var heard = new Heard(did, said);
        void Read(string line)
        {
            if (line.Length > 0 && line[0] == '{' && Parse(line) is { } message) Understand(message, heard);
        }

        using (var process = new AdviserProcess(Executable, Arguments(question), question.Folder, Read, this is ClaudeAdviser))
        {
            process.Send(Input(question));
            process.EndInput();
            var problem = await process.EndedAsync(cancel).ConfigureAwait(false);
            if (heard.Problem != null || problem != null) throw new IOException(heard.Problem ?? heard.Warning ?? problem);
        }
        return heard.Answer.Trim().Length > 0 ? heard.Answer : throw new IOException(heard.Warning ?? "It gave no answer.");
    }

    private protected abstract void Understand(JsonObject message, Heard heard);

    protected virtual string Input(AdviserQuestion question) => question.Text;

    protected abstract string Arguments(AdviserQuestion question);

    protected static string Words(IEnumerable<string?> parts) => string.Join(" ", parts.Where(part => part != null));

    private static JsonObject? Parse(string line)
    {
        try
        {
            return JsonNode.Parse(line) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private protected sealed class Heard
    {
        public Heard(Action<string> step, Action<string> text)
        {
            Step = step;
            Text = text;
        }

        public Action<string> Step { get; }
        public Action<string> Text { get; }
        public string Answer { get; set; } = "";
        public string? Problem { get; set; }
        public string? Warning { get; set; }
    }
}
