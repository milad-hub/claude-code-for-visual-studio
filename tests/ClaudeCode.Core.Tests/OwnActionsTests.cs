using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class OwnActionsTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly string file;
    private readonly OwnActions actions;

    public OwnActionsTests()
    {
        file = Path.Combine(root, "data", "own-actions.json");
        actions = new OwnActions(file);
    }

    public void Dispose() => Directory.Delete(root, true);

    private static OwnAction Action(string name, string prompt = "Look at this:") => new() { Name = name, Prompt = prompt };

    [Fact]
    public void KeepsWhatWasSavedAndTellsIt()
    {
        Assert.Empty(actions.Read());
        Assert.Empty(actions.ForMenu());
        var told = 0;
        actions.Saved += (_, _) => told++;
        actions.Save([Action(" Names & types ", "First line\r\nzweite Zeile ü \n"), Action("Speed")]);
        Assert.Equal(1, told);
        var read = new OwnActions(file).Read();
        Assert.Equal(["Names & types", "Speed"], read.Select(action => action.Name));
        Assert.Equal("First line\nzweite Zeile ü", read[0].Prompt);
        Assert.Contains("Names & types", File.ReadAllText(file));
        Assert.Equal(2, actions.ForMenu().Count);
        actions.Save([]);
        Assert.Empty(actions.ForMenu());
    }

    [Fact]
    public void RefusesWhatTheMenuCannotShow()
    {
        void Refused(string text, params OwnAction[] wanted) => Assert.StartsWith(text, Assert.Throws<ArgumentException>(() => actions.Save(wanted)).Message);
        Refused("There is room for 5 actions.", [.. Enumerable.Range(1, 6).Select(i => Action($"{i}"))]);
        Refused("Give the action a name", Action(" "));
        Refused("Give the action a name", Action("two\nlines"));
        Refused("Give the action a name", Action(new string('x', 41)));
        Refused("Write what Claude should do", Action("Speed", "\n "));
        Refused("The prompt can have up to 10,000", Action("Speed", new string('x', 10_001)));
        Assert.False(File.Exists(file));
    }

    [Fact]
    public void ADamagedFileIsNeverOverwritten()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, "[{\"name\":");
        Assert.Contains("is not valid JSON", Assert.Throws<IOException>(() => actions.Save([Action("Speed")])).Message);
        Assert.Empty(actions.ForMenu());
        Assert.Equal("[{\"name\":", File.ReadAllText(file));
    }

    [Fact]
    public void WrongEntriesOfAnEditedFileAreLeftOut()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        File.WriteAllText(file, """[null, {"name":null,"prompt":"a"}, {"name":"Speed","prompt":"Faster:"}, {"name":"Empty"}]""");
        Assert.Equal("Speed", Assert.Single(actions.ForMenu()).Name);
    }

    [Fact]
    public void ThePageReadsAndSavesThem()
    {
        using var messages = new BlockingCollection<JsonNode>();
        using var chat = new ChatController(m => messages.Add(JsonNode.Parse(m)!), () => null, new SessionStore(root), new ClaudeSettings(root), actions: actions) { Folder = root };
        JsonNode Do(string json)
        {
            Assert.True(chat.Handle(JsonElement.Parse(json)));
            Assert.True(messages.TryTake(out var answer, TimeSpan.FromSeconds(15)));
            return answer;
        }
        var saved = Do("""{"kind":"saveOwnActions","request":4,"items":[{"name":"Speed","prompt":"Faster:"}]}""");
        Assert.Equal((4, "own_actions", null), ((int)saved["request"]!, (string?)saved["panel"], (string?)saved["error"]));
        Assert.Equal("""{"kind":"ownActions","items":[{"name":"Speed","prompt":"Faster:"}]}""", Do("""{"kind":"ownActions"}""").ToJsonString());
        Assert.StartsWith("Give the action a name", (string?)Do("""{"kind":"saveOwnActions","request":5,"items":[{"prompt":"Faster:"}]}""")["error"]);
    }
}
