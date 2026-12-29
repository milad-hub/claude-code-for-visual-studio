using System.Text.Json;
using ClaudeCode.Core;
using Xunit;

public sealed class StoreTests : IDisposable
{
    private const string Id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;

    public void Dispose() => Directory.Delete(root, true);

    private string Project(string folder)
    {
        var path = Path.Combine(root, "projects", SessionStore.EncodeFolder(folder));
        Directory.CreateDirectory(path);
        return path;
    }

    [Fact]
    public void ListsSessionsNewestFirstAndSkipsOtherFiles()
    {
        var project = Project(@"C:\work\app");
        var older = "11111111-1111-1111-1111-111111111111";
        File.WriteAllText(Path.Combine(project, Id + ".jsonl"), "{\"type\":\"ai-title\",\"aiTitle\":\"Auto\"}\n{\"type\":\"custom-title\",\"customTitle\":\"Mine\"}\nbroken {\n");
        File.WriteAllText(Path.Combine(project, older + ".jsonl"), "{\"type\":\"last-prompt\",\"lastPrompt\":\"fix it  <attached_files> [@a.txt]: @x </attached_files>\"}\n");
        File.WriteAllText(Path.Combine(project, "notes.jsonl"), "{\"type\":\"ai-title\",\"aiTitle\":\"x\"}");
        File.SetLastWriteTimeUtc(Path.Combine(project, older + ".jsonl"), DateTime.UtcNow.AddDays(-1));
        Assert.Equal(new[] { "Mine", "fix it" }, new SessionStore(root).List(@"C:\work\app\").Select(s => s.Title));
        Assert.Equal("Mine", new SessionStore(root).Title(@"C:\work\app", Id));
        Assert.Null(new SessionStore(root).Title(@"C:\work\app", "22222222-2222-2222-2222-222222222222"));
        Assert.Null(new SessionStore(root).Title(@"C:\work\app", "../notes"));
        Assert.True(new SessionStore(root).Has(@"C:\work\app", Id));
        Assert.False(new SessionStore(root).Has(@"C:\work\app", "22222222-2222-2222-2222-222222222222"));
        Assert.False(new SessionStore(root).Has(@"C:\work\app", "notes"));
    }

    [Fact]
    public void OnlyChangedSessionsAreReadAgain()
    {
        var project = Project(@"C:\again");
        var other = "11111111-1111-1111-1111-111111111111";
        string first = Path.Combine(project, Id + ".jsonl"), second = Path.Combine(project, other + ".jsonl");
        foreach (var file in new[] { first, second }) File.WriteAllText(file, "{\"type\":\"ai-title\",\"aiTitle\":\"Old\"}\n");
        var store = new SessionStore(root);
        Assert.Equal(2, store.List(@"C:\again").Count);
        File.AppendAllText(second, "{\"type\":\"custom-title\",\"customTitle\":\"New\"}\n");
        using (new FileStream(first, FileMode.Open, FileAccess.Read, FileShare.None))
            Assert.Equal(["New", "Old"], store.List(@"C:\again").Select(s => s.Title).Order());
        File.Delete(first);
        Assert.Equal("New", Assert.Single(store.List(@"C:\again")).Title);
    }

    [Fact]
    public void SessionsWithoutATitleAreNotReadAgainEither()
    {
        const string titled = "{\"type\":\"ai-title\",\"aiTitle\":\"Old\"}\n";
        var file = new FileInfo(Path.Combine(Project(@"C:\untitled"), Id + ".jsonl"));
        File.WriteAllText(file.FullName, new string(' ', titled.Length));
        var store = new SessionStore(root);
        Assert.Empty(store.List(@"C:\untitled"));
        var written = file.LastWriteTimeUtc;
        File.WriteAllText(file.FullName, titled);
        File.SetLastWriteTimeUtc(file.FullName, written);
        Assert.Empty(store.List(@"C:\untitled"));
        File.SetLastWriteTimeUtc(file.FullName, written.AddSeconds(1));
        Assert.Single(store.List(@"C:\untitled"));
    }

    [Fact]
    public void FindsTheLastGivenNameAtTheStartOfLargeFiles()
    {
        var file = Path.Combine(Directory.CreateDirectory(Path.Combine(root, "projects", "C--large")).FullName, Id + ".jsonl");
        const string names = "{\"type\":\"custom-title\",\"customTitle\":\"First\"}\n{\"type\":\"custom-title\",\"customTitle\":\"Zażółć\"}\n";
        const string mention = "{\"type\":\"user\",\"copy\":{\"type\":\"custom-title\",\"customTitle\":\"Not this\"}}\n";
        var filler = string.Concat(Enumerable.Repeat("{\"type\":\"user\",\"pad\":\"" + new string('x', 1000) + "\"}\n", 1500));
        File.WriteAllText(file, names + mention + filler + "{\"type\":\"ai-title\",\"aiTitle\":\"Auto\"}\n{\"type\":\"custom-title\",\"custom");
        Assert.Equal("Zażółć", Assert.Single(new SessionStore(root).List(@"C:\large")).Title);
    }

    [Fact]
    public void FindsTitlesAtTheEndOfLargeFiles()
    {
        var file = Path.Combine(Project(@"C:\big"), Id + ".jsonl");
        File.WriteAllText(file, string.Concat(Enumerable.Repeat("{\"type\":\"user\",\"pad\":\"" + new string('x', 1000) + "\"}\n", 1500)) + "{\"type\":\"custom-title\",\"customTitle\":\"End\"}\n");
        Assert.Equal("End", Assert.Single(new SessionStore(root).List(@"C:\big")).Title);
    }

    [Fact]
    public void TranscriptFollowsTheLastBranchOnly()
    {
        var lines = new[]
        {
            "{\"type\":\"user\",\"uuid\":\"a\",\"parentUuid\":null}",
            "{\"type\":\"assistant\",\"uuid\":\"b\",\"parentUuid\":\"a\"}",
            "{\"type\":\"assistant\",\"uuid\":\"rewound\",\"parentUuid\":\"a\"}",
            "{\"type\":\"system\",\"uuid\":\"s\",\"parentUuid\":null,\"logicalParentUuid\":\"b\"}",
            "{\"type\":\"user\",\"uuid\":\"meta\",\"parentUuid\":\"s\",\"isMeta\":true}",
            "{\"type\":\"user\",\"uuid\":\"c\",\"parentUuid\":\"meta\"}",
            "{\"type\":\"user\",\"uuid\":\"side\",\"parentUuid\":\"c\",\"isSidechain\":true}",
        };
        File.WriteAllLines(Path.Combine(Project(@"C:\t"), Id + ".jsonl"), lines);
        Assert.Equal(new[] { lines[0], lines[1], lines[5] }, new SessionStore(root).Transcript(@"C:\t", Id));
        Assert.Empty(new SessionStore(root).Transcript(@"C:\t", "..\\..\\secret"));
        Assert.Equal("b", new SessionStore(root).MessageBefore(@"C:\t", Id, "c"));
        Assert.Equal("a", new SessionStore(root).MessageBefore(@"C:\t", Id, "rewound"));
        Assert.Null(new SessionStore(root).MessageBefore(@"C:\t", Id, "a"));
        Assert.Null(new SessionStore(root).MessageBefore(@"C:\t", Id, "unknown"));
    }

    [Fact]
    public void CompactionIsPartOfTheTranscript()
    {
        var lines = new[]
        {
            "{\"type\":\"user\",\"uuid\":\"a\",\"parentUuid\":null}",
            "{\"type\":\"system\",\"subtype\":\"compact_boundary\",\"uuid\":\"k\",\"parentUuid\":null,\"logicalParentUuid\":\"a\"}",
            "{\"type\":\"user\",\"uuid\":\"s\",\"parentUuid\":\"k\",\"isCompactSummary\":true}",
        };
        File.WriteAllLines(Path.Combine(Project(@"C:\t"), Id + ".jsonl"), lines);
        Assert.Equal(lines, new SessionStore(root).Transcript(@"C:\t", Id));
    }

    [Fact]
    public void MessagesSentDuringAReplyAreShownAndCanBeRewound()
    {
        var lines = new[]
        {
            "{\"type\":\"user\",\"uuid\":\"a\",\"parentUuid\":null}",
            "{\"type\":\"assistant\",\"uuid\":\"b\",\"parentUuid\":\"a\"}",
            "{\"type\":\"attachment\",\"uuid\":\"q\",\"parentUuid\":\"b\",\"attachment\":{\"type\":\"queued_command\",\"commandMode\":\"prompt\",\"source_uuid\":\"sent\",\"prompt\":\"and this\"}}",
            "{\"type\":\"attachment\",\"uuid\":\"n\",\"parentUuid\":\"q\",\"attachment\":{\"type\":\"queued_command\",\"commandMode\":\"task-notification\",\"prompt\":\"done\"}}",
            "{\"type\":\"attachment\",\"uuid\":\"f\",\"parentUuid\":\"n\",\"attachment\":{\"type\":\"file\"}}",
            "{\"type\":\"assistant\",\"uuid\":\"c\",\"parentUuid\":\"f\"}",
        };
        File.WriteAllLines(Path.Combine(Project(@"C:\t"), Id + ".jsonl"), lines);
        var store = new SessionStore(root);
        Assert.Equal(new[] { lines[0], lines[1], lines[2], lines[3], lines[5] }, store.Transcript(@"C:\t", Id));
        Assert.Equal("b", store.MessageBefore(@"C:\t", Id, "sent"));
        Assert.Equal("b", store.MessageBefore(@"C:\t", Id, "q"));
        Assert.Equal("n", store.MessageBefore(@"C:\t", Id, "c"));
    }

    [Theory]
    [InlineData("r1")]
    [InlineData("r2")]
    public void TranscriptKeepsParallelToolCallsAndTheirResults(string next)
    {
        var lines = new[]
        {
            "{\"type\":\"user\",\"uuid\":\"a\",\"parentUuid\":null}",
            "{\"type\":\"assistant\",\"uuid\":\"t1\",\"parentUuid\":\"a\",\"message\":{\"id\":\"m\"}}",
            "{\"type\":\"assistant\",\"uuid\":\"t2\",\"parentUuid\":\"t1\",\"message\":{\"id\":\"m\"}}",
            "{\"type\":\"user\",\"uuid\":\"r1\",\"parentUuid\":\"t1\",\"sourceToolAssistantUUID\":\"t1\"}",
            "{\"type\":\"user\",\"uuid\":\"r2\",\"parentUuid\":\"t2\",\"sourceToolAssistantUUID\":\"t2\"}",
            "{\"type\":\"assistant\",\"uuid\":\"rewound\",\"parentUuid\":\"r2\",\"message\":{\"id\":\"old\"}}",
            "{\"type\":\"user\",\"uuid\":\"lost\",\"parentUuid\":\"rewound\",\"sourceToolAssistantUUID\":\"rewound\"}",
            "{\"type\":\"assistant\",\"uuid\":\"end\",\"parentUuid\":\"" + next + "\",\"message\":{\"id\":\"n\"}}",
        };
        File.WriteAllLines(Path.Combine(Project(@"C:\t"), Id + ".jsonl"), lines);
        var shown = new SessionStore(root).Transcript(@"C:\t", Id).ToList();
        Assert.Equal(new[] { lines[0], lines[1], lines[2], lines[3], lines[4], lines[7] }.OrderBy(l => l), shown.OrderBy(l => l));
        Assert.True(shown.IndexOf(lines[1]) < shown.IndexOf(lines[3]) && shown.IndexOf(lines[2]) < shown.IndexOf(lines[4]));
        Assert.Equal(lines[7], shown.Last());
    }

    [Fact]
    public void TrustComesFromClaudeOrFromTheUser()
    {
        var account = Path.Combine(root, ".claude.json");
        var own = Path.Combine(root, "own", "trusted.txt");
        File.WriteAllText(account, "{\"projects\":{\"C:/known\":{\"hasTrustDialogAccepted\":true},\"C:/refused\":{\"hasTrustDialogAccepted\":false}}}");
        var trust = new FolderTrust(account, own);
        Assert.True(trust.IsTrusted(@"c:\Known\"));
        Assert.False(trust.IsTrusted(@"C:\refused"));
        Assert.False(trust.IsTrusted(@"C:\known\child"));
        trust.Trust(@"C:\refused");
        Assert.True(new FolderTrust(account, own).IsTrusted(@"C:\refused"));
        Assert.False(new FolderTrust(Path.Combine(root, "missing"), Path.Combine(root, "none")).IsTrusted(@"C:\known"));
    }

    [Fact]
    public void LocatorTakesTheFirstOneInPathAsATerminalDoes()
    {
        var npm = @"C:\Users\u\AppData\Roaming\npm\claude.cmd";
        Assert.Equal(npm, ClaudeLocator.Find(@"C:\a;bad|path;relative", @"C:\Users\u", @"C:\Users\u\AppData\Roaming", f => f == npm));
        Assert.Equal(@"C:\tools\claude.exe", ClaudeLocator.Find(@"C:\tools", @"C:\Users\u", @"C:\x", _ => true));
        Assert.Equal(@"C:\Users\u\.local\bin\claude.exe", ClaudeLocator.Find("", @"C:\Users\u", @"C:\x", _ => true));
        Assert.Null(ClaudeLocator.Find("", @"C:\Users\u", @"C:\x", _ => false));
    }

    private const string Folder = @"C:\search";

    private void Session(string id, int daysAgo, params object[] records)
    {
        var file = Path.Combine(Project(Folder), id + ".jsonl");
        File.WriteAllLines(file, records.Prepend(new { type = "ai-title", aiTitle = "Session " + id[..1] }).Select(record => JsonSerializer.Serialize(record)));
        File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddDays(-daysAgo));
    }

    private static object Said(string type, string uuid, object content, bool isMeta = false, bool isSidechain = false) =>
        new { type, uuid, isMeta, isSidechain, message = new { content } };

    private List<(SessionMatch? Match, int Left)> Search(string query, CancellationToken cancel = default)
    {
        var found = new List<(SessionMatch?, int)>();
        new SessionStore(root).Search(Folder, query, false, (match, left) => found.Add((match, left)), cancel);
        return found;
    }

    [Fact]
    public void TextIsFoundInWhatWasSaidAndNowhereElse()
    {
        Session("11111111-1111-1111-1111-111111111111", 1,
            Said("user", "u1", "Why is the Müller  invoice \"late\"?"),
            Said("assistant", "a1", new object[] { new { type = "thinking", thinking = "late thought" }, new { type = "text", text = "The invoice\nis late, very LATE." } }),
            Said("user", "u2", new object[] { new { type = "tool_result", content = "late output" } }));
        Session("22222222-2222-2222-2222-222222222222", 0,
            Said("user", "u3", "ok <system-reminder>late</system-reminder> <attached_files> late.cs"),
            Said("user", "u4", "late", isMeta: true),
            Said("assistant", "a2", new object[] { new { type = "text", text = "late" } }, isSidechain: true),
            new { type = "last-prompt", lastPrompt = "late" });
        var found = Search("late");
        Assert.Equal([1, 0], found.Select(f => f.Left));
        Assert.Null(found[0].Match);
        var match = found[1].Match!;
        Assert.Equal(("Session 1", "a1", 3, "The invoice is late, very LATE."), (match.Session.Title, match.Message, match.Count, match.Text));
        Assert.Equal("a1", Search("invoice is")[1].Match?.Message);
        Assert.Equal("u1", Search("müller invoice")[1].Match?.Message);
        Assert.Equal("u1", Search("\"late\"?")[1].Match?.Message);
        Assert.All(Search("thought"), f => Assert.Null(f.Match));
        Assert.All(Search("(.*)"), f => Assert.Null(f.Match));
    }

    [Fact]
    public void ALongTextShowsOnlyThePartAroundTheMatch()
    {
        Session(Id, 0, Said("assistant", "a1", new object[] { new { type = "text", text = string.Concat(Enumerable.Repeat("\U0001F600", 400)) + " needle " + new string('y', 900) } }));
        var text = Assert.Single(Search("needle")).Match!.Text;
        Assert.InRange(text.Length, 150, 220);
        Assert.StartsWith("…\U0001F600", text);
        Assert.EndsWith("y…", text);
        Assert.DoesNotContain('\uFFFD', System.Text.Encoding.UTF8.GetString(System.Text.Encoding.UTF8.GetBytes(text)));
    }

    [Fact]
    public void ASearchCanBeStoppedAndAnswersInAnEmptyFolder()
    {
        Assert.Equal([(null, 0)], Search("late"));
        Session(Id, 0, Said("user", "u1", "late"));
        using var stop = new CancellationTokenSource();
        stop.Cancel();
        Assert.Throws<OperationCanceledException>(() => Search("late", stop.Token));
    }
}
