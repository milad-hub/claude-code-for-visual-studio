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
