using System.Globalization;
using System.Text;
using System.Text.Json;
using ClaudeCode.Core;
using Xunit;

public sealed class TurnTests : IDisposable
{
    private const string Session = "0b8f1a52-0c3d-4e5f-8a9b-1c2d3e4f5a6b";
    private const string One = "11111111-1111-4111-8111-111111111111";
    private const string Two = "22222222-2222-4222-8222-222222222222";
    private const string Queued = "33333333-3333-4333-8333-333333333333";
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly string folder;
    private readonly SessionStore store;
    private readonly List<string> lines = [];
    private string? last;
    private int clock;

    public TurnTests()
    {
        folder = Directory.CreateDirectory(Path.Combine(root, "work")).FullName;
        store = new SessionStore(Path.Combine(root, "config"));
    }

    public void Dispose() => Directory.Delete(root, true);

    private string At(string name) => Path.Combine(folder, name);

    private string Time() => new DateTime(2026, 12, 25, 10, 0, 0, DateTimeKind.Utc).AddSeconds(clock++).ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);

    private void Prompt(string id, bool queued = false)
    {
        var uuid = queued ? Guid.NewGuid().ToString() : id;
        lines.Add(queued
            ? JsonSerializer.Serialize(new { type = "attachment", uuid, parentUuid = last, timestamp = Time(), attachment = new { type = "queued_command", commandMode = "prompt", prompt = "also", source_uuid = id } })
            : JsonSerializer.Serialize(new { type = "user", uuid, parentUuid = last, timestamp = Time(), message = new { role = "user", content = "do it" } }));
        last = uuid;
    }

    private void Result(object result)
    {
        var uuid = Guid.NewGuid().ToString();
        lines.Add(JsonSerializer.Serialize(new { type = "user", uuid, parentUuid = last, timestamp = Time(), message = new { role = "user", content = new[] { new { type = "tool_result", tool_use_id = "t" } } }, toolUseResult = result }));
        last = uuid;
    }

    private void Keep(string name, string? content, int version = 1)
    {
        var file = content == null ? null : $"{name.GetHashCode():x8}@v{version}";
        if (file != null)
        {
            Directory.CreateDirectory(Path.Combine(root, "config", "file-history", Session));
            File.WriteAllText(Path.Combine(root, "config", "file-history", Session, file), content);
        }
        lines.Add(JsonSerializer.Serialize(new { type = "file-history-delta", trackingPath = name, backup = new { backupFileName = file, version, backupTime = Time() } }));
    }

    private void Edit(string name, string? original, string before, string after, bool all = false) =>
        Result(new { filePath = At(name), oldString = before, newString = after, originalFile = original, replaceAll = all, structuredPatch = new[] { new { lines = new[] { "-" + before, "+" + after } } } });

    private IReadOnlyList<TurnChange> Read(string prompt = One, string? next = null)
    {
        var project = Directory.CreateDirectory(Path.Combine(root, "config", "projects", SessionStore.EncodeFolder(folder))).FullName;
        File.WriteAllLines(Path.Combine(project, Session + ".jsonl"), lines);
        return FileChanges.InTurn(folder, store.Turn(folder, Session, prompt, next), store.Backups(folder, Session));
    }

    private static void NoBin(string path) => Assert.Fail(path);

    [Fact]
    public void UndoWritesTheExactBytesBack()
    {
        Prompt(One);
        Keep("a.cs", "\uFEFFone\r\ntwo\r\n");
        Edit("a.cs", "\uFEFFone\ntwo\n", "one", "1");
        Edit("a.cs", "\uFEFF1\ntwo\n", "two", "2");
        Keep("w.cs", "old\r\n");
        Result(new { type = "update", filePath = At("w.cs"), content = "new\n", originalFile = "old\n", structuredPatch = new[] { new { lines = new[] { "-old", "+new" } } } });
        File.WriteAllText(At("a.cs"), "\uFEFF1\r\n2\r\n");
        File.WriteAllText(At("w.cs"), "new\n");
        var changes = Read();
        Assert.Equal([(At("a.cs"), 2, 2, ""), (At("w.cs"), 1, 1, "")], changes.Select(c => (c.Change.Path, c.Change.Added, c.Change.Removed, c.Note)));
        Assert.Equal(("one\r\ntwo\r\n", null), (changes[0].Change.Before, changes[0].Change.After));
        changes[0].Undo(NoBin);
        Assert.Equal(Encoding.UTF8.GetBytes("\uFEFFone\r\ntwo\r\n"), File.ReadAllBytes(At("a.cs")));
        Assert.Equal("new\n", File.ReadAllText(At("w.cs")));
        changes[1].Undo(NoBin);
        Assert.Equal("old\r\n", File.ReadAllText(At("w.cs")));
        Assert.Equal(["undone", "undone"], Read().Select(c => c.Note));
    }

    [Fact]
    public void OnePartIsUndoneAndTheRestStays()
    {
        const string old = "\uFEFFusing A;\r\nint a = 1;\r\nint b = 2;\nint c = 3;\r\nint d = 4;";
        const string clean = "using A;\nint a = 1;\nint b = 2;\nint c = 3;\nint d = 4;";
        Prompt(One);
        Keep("a.cs", old);
        Edit("a.cs", clean, "int a = 1;", "int a = 10;\nint x = 0;");
        Edit("a.cs", clean.Replace("int a = 1;", "int a = 10;\nint x = 0;"), "int c = 3;\n", "");
        Edit("a.cs", "using A;\nint a = 10;\nint x = 0;\nint b = 2;\nint d = 4;", "int d = 4;", "int d = 4;\nint e = 5;");
        File.WriteAllText(At("a.cs"), "\uFEFFusing A;\r\nint a = 10;\r\nint x = 0;\r\nint b = 2;\nint d = 4;\r\nint e = 5;");
        var change = Assert.Single(Read());
        Assert.Equal(["-int a = 1;", "+int a = 10;", "+int x = 0;"], change.Parts[0].Lines.Where(l => l[0] != ' '));
        Assert.Equal([(1, 1), (1, 2), (3, 3)], change.Parts.Select(p => (p.OldStart, p.NewStart)));
        change.Undo(2, NoBin);
        Assert.Equal("\uFEFFusing A;\r\nint a = 10;\r\nint x = 0;\r\nint b = 2;\nint d = 4;", Encoding.UTF8.GetString(File.ReadAllBytes(At("a.cs"))));
        change = Assert.Single(Read());
        Assert.Equal("", change.Note);
        Assert.Equal([false, false, true], change.Parts.Select(p => p.Undone));
        Assert.Throws<InvalidOperationException>(() => change.Undo(2, NoBin));
        change.Undo(0, NoBin);
        Assert.Equal("\uFEFFusing A;\r\nint a = 1;\r\nint b = 2;\nint d = 4;", Encoding.UTF8.GetString(File.ReadAllBytes(At("a.cs"))));
        Assert.Single(Read()).Undo(1, NoBin);
        Assert.Equal(old, Encoding.UTF8.GetString(File.ReadAllBytes(At("a.cs"))));
        Assert.Equal("undone", Assert.Single(Read()).Note);
    }

    [Fact]
    public void AfterOnePartTheWholeFileCanStillBeUndone()
    {
        Prompt(One);
        Keep("a.cs", "one\ntwo\nthree\n");
        Edit("a.cs", "one\ntwo\nthree\n", "one", "1");
        Edit("a.cs", "1\ntwo\nthree\n", "three", "3");
        File.WriteAllText(At("a.cs"), "1\ntwo\n3\n");
        Assert.Single(Read()).Undo(0, NoBin);
        Assert.Equal("one\ntwo\n3\n", File.ReadAllText(At("a.cs")));
        var change = Assert.Single(Read());
        File.WriteAllText(At("a.cs"), "one\ntwo\n3\nmine\n");
        Assert.Contains("changed since", Assert.Throws<InvalidOperationException>(() => change.Undo(1, NoBin)).Message);
        Assert.Equal("changed since", Assert.Single(Read()).Note);
        File.WriteAllText(At("a.cs"), "one\ntwo\n3\n");
        Assert.Single(Read()).Undo(NoBin);
        Assert.Equal("one\ntwo\nthree\n", File.ReadAllText(At("a.cs")));
    }

    [Fact]
    public void PartsOfALongFileStaySmall()
    {
        var old = string.Join("\n", Enumerable.Range(0, 20_000).Select(i => $"line {i}"));
        Prompt(One);
        Keep("a.cs", old);
        Edit("a.cs", old, "line 10\n", "first\n");
        Edit("a.cs", old.Replace("line 10\n", "first\n"), "line 19000\n", "last\n");
        File.WriteAllText(At("a.cs"), old.Replace("line 10\n", "first\n").Replace("line 19000\n", "last\n"));
        var parts = Assert.Single(Read()).Parts;
        Assert.Equal([(8, 8), (18998, 8)], parts.Select(p => (p.NewStart, p.Lines.Count)));
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    public void EveryOrderOfUndoEndsAtTheOriginal(int seed)
    {
        var random = new Random(seed);
        string Text(int lines) => string.Concat(Enumerable.Range(0, lines).Select(_ => "abcd"[random.Next(4)] + (random.Next(3) == 0 ? "\r\n" : "\n")));
        for (var round = 0; round < 40; round++)
        {
            string old = Text(random.Next(1, 14)), left = Text(random.Next(1, 14)), name = $"r{round}.cs";
            if (old.Replace("\r", "") == left.Replace("\r", "")) continue;
            lines.Clear();
            last = null;
            Prompt(One);
            Keep(name, old);
            Result(new { type = "update", filePath = At(name), content = left.Replace("\r", ""), originalFile = old.Replace("\r", "") });
            File.WriteAllText(At(name), left);
            for (var change = Read()[0]; change.CanUndo; change = Read()[0])
            {
                var open = change.Parts.Select((p, i) => (p, i)).Where(x => !x.p.Undone).Select(x => x.i).ToList();
                change.Undo(open[random.Next(open.Count)], NoBin);
            }
            Assert.Equal(old, File.ReadAllText(At(name)));
        }
    }

    [Fact]
    public void AnUndoThatCannotFinishLeavesTheFileAsItWas()
    {
        Prompt(One);
        Keep("a.cs", "one\n");
        Edit("a.cs", "one\n", "one", "1");
        File.WriteAllText(At("a.cs"), "1\n");
        var change = Assert.Single(Read());
        using (new FileStream(At("a.cs"), FileMode.Open, FileAccess.Read, FileShare.Read)) Assert.ThrowsAny<IOException>(() => change.Undo(NoBin));
        Assert.Equal("1\n", File.ReadAllText(At("a.cs")));
        Assert.Equal(["a.cs"], Directory.GetFiles(folder).Select(Path.GetFileName));
        change.Undo(NoBin);
        Assert.Equal("one\n", File.ReadAllText(At("a.cs")));
        Assert.Equal(["a.cs"], Directory.GetFiles(folder).Select(Path.GetFileName));
    }

    [Fact]
    public void ACreatedFileGoesToTheRecycleBin()
    {
        Prompt(One);
        Keep("new.txt", null);
        Result(new { type = "create", filePath = At("new.txt"), content = "hi\n", originalFile = (string?)null, structuredPatch = Array.Empty<object>() });
        Edit("new.txt", "hi\n", "hi", "hello");
        File.WriteAllText(At("new.txt"), "hello\n");
        var change = Assert.Single(Read());
        Assert.True(change.Created);
        string? gone = null;
        change.Undo(path => gone = path);
        Assert.Equal(At("new.txt"), gone);
        Assert.True(File.Exists(At("new.txt")));
        File.Delete(At("new.txt"));
        Assert.Equal("undone", Assert.Single(Read()).Note);
    }

    [Fact]
    public void AFileThatIsNotAsClaudeLeftItIsNeverTouched()
    {
        Prompt(One);
        Keep("a.cs", "one\n");
        Edit("a.cs", "one\n", "one", "1");
        File.WriteAllText(At("a.cs"), "1\n");
        var early = Assert.Single(Read());
        File.WriteAllText(At("a.cs"), "1\nmine\n");
        Assert.Contains("changed since", Assert.Throws<InvalidOperationException>(() => early.Undo(NoBin)).Message);
        var late = Assert.Single(Read());
        Assert.Equal(("changed since", "one\n", "1\n"), (late.Note, late.Change.Before, late.Change.After));
        Assert.Throws<InvalidOperationException>(() => late.Undo(NoBin));
        Assert.Equal("1\nmine\n", File.ReadAllText(At("a.cs")));
        File.Delete(At("a.cs"));
        Assert.Equal("deleted since", Assert.Single(Read()).Note);
    }

    [Fact]
    public void ChangesBetweenTheEditsAreNotLost()
    {
        Prompt(One);
        Keep("a.cs", "one\ntwo\n");
        Edit("a.cs", "one\ntwo\n", "one", "1");
        Edit("a.cs", "1\nTWO by a command\n", "1", "11");
        File.WriteAllText(At("a.cs"), "11\nTWO by a command\n");
        Assert.Equal("also changed by something else", Assert.Single(Read()).Note);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("other\n")]
    public void WithoutTheRightBackupThereIsNoUndo(string? kept)
    {
        Prompt(One);
        if (kept != null) Keep("a.cs", kept);
        Edit("a.cs", "one\n", "one", "1");
        Keep("a.cs", "one\n", 2);
        File.WriteAllText(At("a.cs"), "1\n");
        Assert.Equal("no backup", Assert.Single(Read()).Note);
    }

    [Fact]
    public void ASessionCannotClaimFilesItDidNotMake()
    {
        Prompt(One);
        Result(new { type = "create", filePath = At("claimed.txt"), content = "mine\n", originalFile = (string?)null });
        var outside = Path.Combine(root, "outside.txt");
        lines.Add(JsonSerializer.Serialize(new { type = "file-history-delta", trackingPath = outside, backup = new { backupFileName = (string?)null, backupTime = Time() } }));
        Result(new { type = "create", filePath = outside, content = "mine\n", originalFile = (string?)null });
        File.WriteAllText(At("claimed.txt"), "mine\n");
        File.WriteAllText(outside, "mine\n");
        var changes = Read();
        Assert.Equal(["no backup", "outside this folder"], changes.Select(c => c.Note));
        Assert.All(changes, c => Assert.Throws<InvalidOperationException>(() => c.Undo(NoBin)));
    }

    [Fact]
    public void AFileWithoutItsOldTextIsOnlyListed()
    {
        Prompt(One);
        Edit("big.cs", null, "one", "1");
        File.WriteAllText(At("big.cs"), "1\n");
        Assert.Equal("too large", Assert.Single(Read()).Note);
    }

    [Fact]
    public void ATurnEndsAtTheNextMessage()
    {
        Prompt(One);
        Keep("a.cs", "1\n");
        Edit("a.cs", "1\n", "1", "2");
        Prompt(Queued, true);
        Edit("b.cs", "x x\n", "x", "$&", true);
        Prompt(Two);
        Keep("a.cs", "2\r\n", 2);
        Edit("a.cs", "2\n", "2", "3");
        Edit("same.cs", "x\n", "x", "y");
        Edit("same.cs", "y\n", "y", "x");
        File.WriteAllText(At("a.cs"), "3\n");
        File.WriteAllText(At("b.cs"), "$& $&\n");
        Assert.Equal((At("a.cs"), "changed since"), Assert.Single(Read(One, Queued).Select(c => (c.Change.Path, c.Note))));
        Assert.Equal((At("b.cs"), "no backup"), Assert.Single(Read(Queued, Two).Select(c => (c.Change.Path, c.Note))));
        var change = Assert.Single(Read(Two));
        change.Undo(NoBin);
        Assert.Equal("2\r\n", File.ReadAllText(At("a.cs")));
        Assert.Equal("", Assert.Single(Read(One, Queued)).Note);
        Assert.Empty(Read("44444444-4444-4444-8444-444444444444"));
    }

    [Fact]
    public void BackupNamesCannotLeaveTheirFolder()
    {
        Prompt(One);
        lines.Add(JsonSerializer.Serialize(new { type = "file-history-delta", trackingPath = "a.cs", backup = new { backupFileName = @"..\..\secret", backupTime = Time() } }));
        lines.Add(JsonSerializer.Serialize(new { type = "file-history-snapshot", snapshot = new { trackedFileBackups = new Dictionary<string, object> { ["b.cs"] = new { backupFileName = "0a@v3", backupTime = Time() }, ["//server/share/c.cs"] = new { backupFileName = "0b@v1", backupTime = Time() } } } }));
        Read();
        Assert.Equal((At("b.cs"), Path.Combine(root, "config", "file-history", Session, "0a@v3")), Assert.Single(store.Backups(folder, Session).Select(b => (b.Path, b.File))));
    }

    private IReadOnlyList<OtherChange> Others(string prompt = One, string? next = null)
    {
        Read(prompt, next);
        var turn = store.Turn(folder, Session, prompt, next);
        return OtherChanges.InTurn(turn, store.Subagents(folder, Session, turn));
    }

    private void Command(string[] changed, string[]? created = null, string[]? deleted = null, params object[] files) => Result(new
    {
        stdout = "",
        bashEditDiff = new { files, moreFiles = 0, changedFiles = changed.Select(At), createdFiles = created?.Select(At), deletedFiles = deleted?.Select(At) },
    });

    private object Hunk(string name, params string[] shown) => new { filePath = At(name), hunks = new[] { new { oldStart = 3, newStart = 4, lines = shown } } };

    private void Agent(string agent, string call, params object[] content)
    {
        var place = Directory.CreateDirectory(Path.Combine(root, "config", "projects", SessionStore.EncodeFolder(folder), Session, "subagents")).FullName;
        File.WriteAllText(Path.Combine(place, $"agent-{agent}.meta.json"), JsonSerializer.Serialize(new { toolUseId = call }));
        File.WriteAllLines(Path.Combine(place, $"agent-{agent}.jsonl"), content.Select(part => JsonSerializer.Serialize(new { message = new { content = new[] { part } } })));
    }

    private void Says(params object[] content)
    {
        var uuid = Guid.NewGuid().ToString();
        lines.Add(JsonSerializer.Serialize(new { type = "assistant", uuid, parentUuid = last, timestamp = Time(), message = new { content } }));
        last = uuid;
    }

    private object Uses(string id, string name, string file) => new { type = "tool_use", id, name, input = new { file_path = At(file) } };

    private static object Answers(string id, bool failed = false) => new { type = "tool_result", tool_use_id = id, is_error = failed, content = "" };

    [Fact]
    public void FilesChangedByCommandsAreListed()
    {
        Prompt(One);
        Command(["a.cs", "new.cs", "temp.py"], ["new.cs", "temp.py"], null, Hunk("a.cs", " one", "-two", "+2", "+3"), Hunk("new.cs", "+x"));
        Command(["a.cs", "temp.py", "old.cs"], null, ["temp.py", "old.cs"], Hunk("a.cs", "-four"));
        Prompt(Two);
        Command(["later.cs"]);
        var others = Others(next: Two);
        Assert.Equal(
            [(At("a.cs"), false, false, 2, 2, 2), (At("new.cs"), true, false, 1, 0, 1), (At("old.cs"), false, true, 0, 0, 0)],
            others.Select(c => (c.Path, c.Created, c.Deleted, c.Added, c.Removed, c.Parts.Count)));
        Assert.Equal((3, 4), (others[0].Parts[0].OldStart, others[0].Parts[0].NewStart));
        Assert.All(others, c => Assert.False(c.BySubagent));
        Assert.Empty(Read(next: Two));
    }

    [Fact]
    public void FilesChangedBySubagentsAreListedUnderTheReplyThatStartedThem()
    {
        Prompt(One);
        Says(new { type = "tool_use", id = "call1", name = "Agent", input = new { } });
        Prompt(Two);
        Says(new { type = "tool_use", id = "call2", name = "Agent", input = new { } }, new { type = "text", text = "call1 has ended" });
        Agent("a", "call1", Uses("e1", "Edit", "a.cs"), Answers("e1"), Uses("e2", "Write", "refused.cs"), Answers("e2", true), Uses("e3", "Edit", "waiting.cs"),
            new { type = "tool_use", id = "deep", name = "Agent", input = new { } });
        Agent("b", "deep", Uses("e4", "Write", "b.cs"), Answers("e4"), Uses("e5", "Edit", "b.cs"), Answers("e5"));
        Agent("c", "call2", Uses("e6", "Write", "c.cs"), Answers("e6"));
        Assert.Equal([(At("a.cs"), true), (At("b.cs"), true)], Others(next: Two).Select(c => (c.Path, c.BySubagent)));
        Assert.Equal([At("c.cs")], Others(Two).Select(c => c.Path));
    }

    [Fact]
    public void ALongCommandChangeStaysSmall()
    {
        Prompt(One);
        Command(["a.cs"], null, null, Hunk("a.cs", [.. Enumerable.Repeat("+" + new string('x', 5000), 1000)]));
        var part = Assert.Single(Assert.Single(Others()).Parts);
        Assert.Equal((400, 600), (part.Lines.Count, part.More));
        Assert.All(part.Lines, line => Assert.True(line.Length < 1010));
    }
}
