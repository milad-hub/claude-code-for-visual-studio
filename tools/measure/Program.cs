using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using ClaudeCode.Core;

const int Sessions = 200;
const int SessionSize = 1_200_000;
const int BigSize = 50_000_000;
const int Runs = 5;

AppDomain.MonitoringIsEnabled = true;
var place = Path.Combine(Path.GetTempPath(), "claude-code-measure-" + Guid.NewGuid().ToString("N"));
try
{
    var project = Path.Combine(place, "Shop");
    var many = Path.Combine(place, "many");
    var one = Path.Combine(place, "one");
    Directory.CreateDirectory(project);
    var names = Enumerable.Range(1, Sessions).Select(i => $"00000000-0000-4000-8000-{i:d12}").ToList();
    foreach (var name in names) Write(many, project, name, SessionSize);
    Write(one, project, names[0], BigSize);
    for (var i = 0; i < 5000; i++)
    {
        var folder = Path.Combine(project, "src", $"area{i / 100}");
        if (i % 100 == 0) Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, $"File{i}.cs"), "");
    }
    SessionStore store = new SessionStore(many);
    if (store.List(project).Count != Sessions) throw new InvalidOperationException("The sessions were not found.");
    Measure("first session list", () => store = new SessionStore(many), () => store.List(project));
    Measure("next session list", () => { }, () => store.List(project));
    Measure("open a 50 MB session", () => store = new SessionStore(one), () => store.Transcript(project, names[0]));
    Measure("changes of a 50 MB session", () => { }, () => FileChanges.InTurn(project, store.Turn(project, names[0], "u-10", null), store.Backups(project, names[0])));
    var files = new ProjectFiles();
    Measure("first file search", () => files = new ProjectFiles(), () => files.Find(project, "File42"));
    Measure("next file search", () => { }, () => files.Find(project, "File42"));
}
finally
{
    if (Directory.Exists(place)) Directory.Delete(place, true);
}

static void Measure(string name, Action prepare, Action work)
{
    var best = double.MaxValue;
    var memory = long.MaxValue;
    for (var i = 0; i < Runs; i++)
    {
        prepare();
        GC.Collect();
        GC.WaitForPendingFinalizers();
        GC.Collect();
        var before = AppDomain.CurrentDomain.MonitoringTotalAllocatedMemorySize;
        var clock = Stopwatch.StartNew();
        work();
        best = Math.Min(best, clock.Elapsed.TotalMilliseconds);
        memory = Math.Min(memory, AppDomain.CurrentDomain.MonitoringTotalAllocatedMemorySize - before);
    }
    Console.WriteLine(FormattableString.Invariant($"{name}|{best:0.0}|{memory / 1e6:0.0}"));
}

static void Write(string config, string project, string id, int size)
{
    var folder = Path.Combine(config, "projects", SessionStore.EncodeFolder(project));
    Directory.CreateDirectory(folder);
    var answer = string.Concat(Enumerable.Repeat("The total is counted once and the tax is added at the end. ", 40));
    using (var file = new StreamWriter(Path.Combine(folder, id + ".jsonl"), false, new UTF8Encoding(false)))
    {
        file.NewLine = "\n";
        long written = 0;
        for (var i = 0; written < size; i++)
        {
            var kind = i % 2 == 0 ? "user" : "assistant";
            var prefix = i % 2 == 0 ? "u" : "a";
            var parent = i == 0 ? "null" : $"\"{(i % 2 == 0 ? "a" : "u")}-{i - 1}\"";
            var text = i % 2 == 0 ? $"\"Question {i}\"" : $"[{{\"type\":\"text\",\"text\":\"{answer}\"}}]";
            var line = $"{{\"type\":\"{kind}\",\"uuid\":\"{prefix}-{i}\",\"parentUuid\":{parent},\"timestamp\":\"2026-12-26T10:00:00Z\",\"message\":{{\"id\":\"m-{i}\",\"content\":{text}}}}}";
            file.WriteLine(line);
            if (i == 5) file.WriteLine($"{{\"type\":\"ai-title\",\"aiTitle\":\"Session {id}\"}}");
            written += line.Length;
        }
        file.WriteLine("{\"type\":\"last-prompt\",\"lastPrompt\":\"The last question\"}");
    }
}
