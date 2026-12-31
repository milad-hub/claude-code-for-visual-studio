using ClaudeCode.Core;
using Xunit;

public sealed class DataFolderTests : IDisposable
{
    private readonly string parent = Directory.CreateTempSubdirectory("data-folder-").FullName;

    private string Old => Path.Combine(parent, "ClaudeCodeUnofficial");

    private string New => Path.Combine(parent, "ClaudeCodeForVisualStudio");

    public void Dispose() => Directory.Delete(parent, true);

    private static void Write(string folder, string text)
    {
        Directory.CreateDirectory(Path.Combine(folder, "open-chats"));
        File.WriteAllText(Path.Combine(folder, "open-chats", "one.json"), text);
    }

    private static string Read(string folder) => File.ReadAllText(Path.Combine(folder, "open-chats", "one.json"));

    [Fact]
    public void OldDataMovesToTheNewName()
    {
        Write(Old, "kept");
        Assert.Equal("ClaudeCodeForVisualStudio", DataFolder.Move(parent));
        Assert.Equal("kept", Read(New));
        Assert.False(Directory.Exists(Old));
    }

    [Fact]
    public void NewDataIsNeverOverwritten()
    {
        Write(Old, "old");
        Write(New, "new");
        Assert.Equal("ClaudeCodeForVisualStudio", DataFolder.Move(parent));
        Assert.Equal("new", Read(New));
        Assert.Equal("old", Read(Old));
    }

    [Fact]
    public void WithoutOldDataNothingIsMade()
    {
        Assert.Equal("ClaudeCodeForVisualStudio", DataFolder.Move(parent));
        Assert.Empty(Directory.GetFileSystemEntries(parent));
    }

    [Fact]
    public void DataInUseStaysAndMovesTheNextTime()
    {
        Write(Old, "kept");
        using (File.Open(Path.Combine(Old, "open-chats", "one.json"), FileMode.Open, FileAccess.ReadWrite, FileShare.Read))
            Assert.Equal("ClaudeCodeUnofficial", DataFolder.Move(parent));
        Assert.Equal("kept", Read(Old));
        Assert.Equal("ClaudeCodeForVisualStudio", DataFolder.Move(parent));
        Assert.Equal("kept", Read(New));
    }
}
