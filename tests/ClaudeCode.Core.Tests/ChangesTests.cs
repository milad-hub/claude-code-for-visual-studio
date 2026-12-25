using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class ChangesTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;

    public void Dispose() => Directory.Delete(root, true);

    private string Save(string name, string text)
    {
        var file = Path.Combine(root, name);
        File.WriteAllText(file, text);
        return file;
    }

    private static JsonObject Input(object value) => (JsonObject)JsonSerializer.SerializeToNode(value)!;

    [Fact]
    public void ProposesAnEditAndKeepsWindowsLineEndings()
    {
        var file = Save("a.cs", "one\r\ntwo\r\ntwo\r\n");
        var first = FileChanges.Proposed("Edit", Input(new { file_path = file, old_string = "one\ntwo", new_string = "1\n2" }))!;
        Assert.Equal("one\r\ntwo\r\ntwo\r\n", first.Before);
        Assert.Equal("1\r\n2\r\ntwo\r\n", first.After);
        Assert.Equal("one\r\n$&\r\n$&\r\n", FileChanges.Proposed("Edit", Input(new { file_path = file, old_string = "two", new_string = "$&", replace_all = true }))!.After);
        Assert.Null(FileChanges.Proposed("Edit", Input(new { file_path = file, old_string = "missing", new_string = "x" })));
        Assert.Equal("1\r\n3\r\ntwo\r\n", FileChanges.Proposed("MultiEdit", Input(new { file_path = file, edits = new[] { new { old_string = "one", new_string = "1" }, new { old_string = "1\ntwo", new_string = "1\n3" } } }))!.After);
    }

    [Theory]
    [InlineData("one\r\ntwo\r\ntwo\r\n", "one\ntwo\ntwo\n")]
    [InlineData("\uFEFFone\ntwo\ntwo", "one\ntwo\ntwo")]
    public void AChangedEditReplacesTheWholeFile(string content, string before)
    {
        var file = Save("a.cs", content);
        var input = Input(new { file_path = file, old_string = "two", new_string = "2", replace_all = true });
        var shown = FileChanges.Proposed("Edit", input)!;
        var changed = FileChanges.Changed("Edit", input, shown, shown.After!.Replace("one", "mine"));
        Assert.Equal(file, (string?)changed["file_path"]);
        Assert.Equal(before, (string?)changed["old_string"]);
        Assert.Equal(before.Replace("two", "2").Replace("one", "mine"), (string?)changed["new_string"]);
        Assert.False(changed.ContainsKey("replace_all"));
        Assert.Equal("two", (string?)input["old_string"]);
        var several = Input(new { file_path = file, edits = new[] { new { old_string = "one", new_string = "1" }, new { old_string = "1", new_string = "3" } } });
        var edits = FileChanges.Changed("MultiEdit", several, FileChanges.Proposed("MultiEdit", several)!, "mine")["edits"]!.AsArray();
        Assert.Equal((before, "mine"), ((string?)Assert.Single(edits)!["old_string"], (string?)edits[0]!["new_string"]));
    }

    [Fact]
    public void AChangedWriteKeepsTheLineEndingsOfClaude()
    {
        var path = Path.Combine(root, "new.txt");
        var input = Input(new { file_path = path, content = "a\nb" });
        var shown = FileChanges.Proposed("Write", input)!;
        Assert.Equal("a\nmine", (string?)FileChanges.Changed("Write", input, shown, "a\r\nmine")["content"]);
        Assert.Equal("", (string?)FileChanges.Changed("Write", input, shown, "")["content"]);
        Assert.Equal("a\r\nmine", (string?)FileChanges.Changed("Write", Input(new { file_path = path, content = "a\r\nb" }), shown, "a\nmine")["content"]);
        var empty = Input(new { file_path = Save("empty.txt", ""), content = "a" });
        Assert.Equal("mine", (string?)FileChanges.Changed("Write", empty, FileChanges.Proposed("Write", empty)!, "mine")["content"]);
    }

    [Fact]
    public void PickedPartsReplaceOnlyTheNewText()
    {
        var file = Save("a.cs", "one\ntwo\nthree\n");
        var input = Input(new { file_path = file, old_string = "one\ntwo\nthree", new_string = "1\ntwo\n3" });
        var picked = FileChanges.Picked("Edit", input, "1\ntwo\nthree")!;
        Assert.Equal((file, "one\ntwo\nthree", "1\ntwo\nthree"), ((string?)picked["file_path"], (string?)picked["old_string"], (string?)picked["new_string"]));
        Assert.Equal("1\ntwo\nthree\n", FileChanges.Proposed("Edit", picked)!.After);
        var none = FileChanges.Proposed("Edit", FileChanges.Picked("Edit", input, "one\ntwo\nthree")!)!;
        Assert.Equal(none.Before, none.After);
        Assert.Null(FileChanges.Picked("Edit", Input(new { file_path = file, old_string = "a", new_string = "b", replace_all = true }), "c"));
        Assert.Null(FileChanges.Picked("Write", Input(new { file_path = file, content = "a" }), "c"));
        Assert.Null(FileChanges.Picked("Bash", Input(new { command = "dir" }), "del"));
    }

    [Fact]
    public void AChangeIsRefusedWhenTheFileIsNotAsShown()
    {
        var file = Save("a.cs", "one\ntwo\n");
        var input = Input(new { file_path = file, old_string = "two", new_string = "2" });
        var shown = FileChanges.Proposed("Edit", input)!;
        string Problem() => Assert.Throws<InvalidOperationException>(() => FileChanges.Changed("Edit", input, shown, "mine")).Message;
        Assert.Contains("Nothing is left", Assert.Throws<InvalidOperationException>(() => FileChanges.Changed("Edit", input, shown, "one\r\ntwo\r\n")).Message);
        Save("a.cs", "one\ntwo\nthree\n");
        Assert.Contains("a.cs changed", Problem());
        File.Delete(file);
        Assert.Contains("a.cs changed", Problem());
        var fresh = Input(new { file_path = Path.Combine(root, "new.txt"), content = "a" });
        var proposed = FileChanges.Proposed("Write", fresh)!;
        Save("new.txt", "someone else");
        Assert.Throws<InvalidOperationException>(() => FileChanges.Changed("Write", fresh, proposed, "mine"));
    }

    [Fact]
    public void AFileInAnotherEncodingCannotBeChanged()
    {
        var file = Path.Combine(root, "old.cs");
        File.WriteAllBytes(file, [(byte)'a', 0xE9, (byte)'\n', (byte)'b']);
        Assert.False(FileChanges.Proposed("Edit", Input(new { file_path = file, old_string = "b", new_string = "c" }))!.Editable);
        Assert.True(FileChanges.Proposed("Edit", Input(new { file_path = Save("a.cs", "b"), old_string = "b", new_string = "c" }))!.Editable);
    }

    [Fact]
    public void ProposesNewFilesAndIgnoresOtherToolsAndNetworkPaths()
    {
        var fresh = FileChanges.Proposed("Write", Input(new { file_path = Path.Combine(root, "new.txt"), content = "hi\n" }))!;
        Assert.Equal("", fresh.Before);
        Assert.Equal("hi\n", fresh.After);
        Assert.Null(FileChanges.Proposed("Write", Input(new { file_path = @"\\server\share\a.txt", content = "hi" })));
        Assert.Null(FileChanges.Proposed("Write", Input(new { file_path = "//server/share/a.txt", content = "hi" })));
        Assert.Null(FileChanges.Proposed("Bash", Input(new { file_path = Save("b.txt", ""), command = "x" })));
    }

    [Theory]
    [InlineData(@"\\server\share\a.txt")]
    [InlineData("//server/share/a.txt")]
    [InlineData(@"\??\UNC\server\share\a.txt")]
    [InlineData("/??/UNC/server/share/a.txt")]
    [InlineData(@"\\?\UNC\server\share\a.txt")]
    [InlineData(@"\\.\C:\a.txt")]
    [InlineData(@"\a.txt")]
    [InlineData("C:a.txt")]
    [InlineData("a.txt")]
    public void NeverReadsPathsWithoutADrive(string path)
    {
        Assert.Null(ProjectFiles.OnDrive(path));
        Assert.Null(FileChanges.Proposed("Write", Input(new { file_path = path, content = "hi" })));
        Assert.Null(ProjectFiles.Resolve(null, path));
    }

    [Fact]
    public void ResolvesDriveAndProjectPaths()
    {
        var file = Save("a.txt", "");
        Assert.Equal(file, ProjectFiles.Resolve(null, file.Replace('\\', '/')));
        Assert.Equal(file, ProjectFiles.Resolve(root, "a.txt"));
    }

    [Fact]
    public void ReviewsEachFileAgainstItsFirstVersion()
    {
        string file = Save("a.cs", "3\r\n"), same = Save("same.cs", "x\n"), made = Save("made.cs", "new\n"), gone = Path.Combine(root, "gone.cs");
        static string Record(object result) => JsonSerializer.Serialize(new { type = "user", toolUseResult = result });
        object Patch(params string[] lines) => new[] { new { lines } };
        var changes = FileChanges.InSession(new[]
        {
            Record(new { filePath = file, originalFile = "1\n", structuredPatch = Patch("-1", "+2") }),
            Record(new { filePath = file, originalFile = "2\n", structuredPatch = Patch("-2", "+3", " same") }),
            Record(new { filePath = same, originalFile = "x\n", structuredPatch = Patch() }),
            Record(new { type = "create", filePath = made, content = "new\n", originalFile = (string?)null, structuredPatch = Array.Empty<object>() }),
            Record(new { filePath = gone, originalFile = "old\n", structuredPatch = Patch("-old") }),
            Record(new { type = "create", filePath = @"C:\Users\you\.claude\plans\a-b.md", content = "plan", originalFile = (string?)null }),
            Record("\"originalFile\""),
        });
        Assert.Equal(new[] { file, made, gone }, changes.Select(c => c.Path));
        Assert.Equal(("1\r\n", null, 2, 2), (changes[0].Before, changes[0].After, changes[0].Added, changes[0].Removed));
        Assert.Equal(("", 1), (changes[1].Before, changes[1].Added));
        Assert.Equal("", changes[2].After);
    }
}
