using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class SessionFilesTests : IDisposable
{
    private const string Id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
    private const string Folder = @"C:\work\app";
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly SessionStore store;
    private readonly SessionFiles files;
    private readonly string project;
    private readonly string archive;

    public SessionFilesTests()
    {
        store = new SessionStore(Path.Combine(root, "config"));
        files = new SessionFiles(store);
        project = Path.Combine(root, "config", "projects", SessionStore.EncodeFolder(Folder));
        archive = Path.Combine(root, "config", "agent-session-archive", SessionStore.EncodeFolder(Folder));
        Directory.CreateDirectory(project);
    }

    public void Dispose() => Directory.Delete(root, true);

    private static string Record(string id) => $$"""{"type":"user","sessionId":"{{id}}","uuid":"a"}""" + "\n";

    private string Write(string id = Id, bool side = true, string? where = null)
    {
        var folder = where ?? project;
        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, id + ".jsonl");
        File.WriteAllText(file, Record(id) + "{\"type\":\"ai-title\",\"aiTitle\":\"Old\"}\n");
        File.SetLastWriteTimeUtc(file, new DateTime(2026, 1, 2, 3, 4, 5, DateTimeKind.Utc));
        if (!side) return file;
        Directory.CreateDirectory(Path.Combine(folder, id, "subagents"));
        File.WriteAllText(Path.Combine(folder, id, "subagents", "one.jsonl"), "x");
        return file;
    }

    [Fact]
    public void RenameAddsATitleAndKeepsTheTime()
    {
        var file = Write();
        File.WriteAllText(file, Record(Id).TrimEnd());
        File.SetLastWriteTimeUtc(file, new DateTime(2026, 1, 2, 3, 4, 5, DateTimeKind.Utc));
        files.Rename(Folder, Id, "  New \"name\"\n here ", false);
        var lines = File.ReadAllLines(file);
        Assert.Equal(2, lines.Length);
        Assert.Equal("New \"name\" here", (string?)JsonNode.Parse(lines[1])!["customTitle"]);
        Assert.Equal(Id, (string?)JsonNode.Parse(lines[1])!["sessionId"]);
        Assert.Equal(2026, File.GetLastWriteTimeUtc(file).Year);
        Assert.Equal("New \"name\" here", store.List(Folder).Single().Title);
        Assert.Throws<ArgumentException>(() => files.Rename(Folder, Id, " \n ", false));
    }

    [Fact]
    public void ArchiveMovesTheSessionAndItsFolderAndBack()
    {
        var file = Write();
        files.Move(Folder, Id, true);
        Assert.False(File.Exists(file));
        Assert.False(Directory.Exists(Path.Combine(project, Id)));
        Assert.True(File.Exists(Path.Combine(archive, Id, "subagents", "one.jsonl")));
        Assert.Empty(store.List(Folder));
        Assert.Equal(Id, store.List(Folder, true).Single().Id);
        files.Move(Folder, Id, false);
        Assert.True(File.Exists(file));
        Assert.True(File.Exists(Path.Combine(project, Id, "subagents", "one.jsonl")));
        Assert.Empty(store.List(Folder, true));
    }

    [Fact]
    public void ArchiveNeverReplacesAnything()
    {
        var file = Write();
        Write(side: false, where: archive);
        File.WriteAllText(Path.Combine(archive, Id + ".jsonl"), "other");
        Assert.Throws<InvalidOperationException>(() => files.Move(Folder, Id, true));
        Assert.True(File.Exists(file));
        Assert.Equal("other", File.ReadAllText(Path.Combine(archive, Id + ".jsonl")));
        File.Delete(Path.Combine(archive, Id + ".jsonl"));
        Directory.CreateDirectory(Path.Combine(archive, Id));
        Assert.Throws<InvalidOperationException>(() => files.Move(Folder, Id, true));
        Assert.True(File.Exists(file));
    }

    [Fact]
    public void AFolderInUsePutsTheSessionBack()
    {
        var file = Write();
        using (File.Open(Path.Combine(project, Id, "subagents", "one.jsonl"), FileMode.Open, FileAccess.Read, FileShare.None))
        {
            Assert.ThrowsAny<IOException>(() => files.Move(Folder, Id, true));
            Assert.ThrowsAny<IOException>(() => files.Delete(Folder, Id, store.List(Folder).Single().Version, false));
        }
        Assert.True(File.Exists(file));
        Assert.True(File.Exists(Path.Combine(project, Id, "subagents", "one.jsonl")));
        Assert.Equal(2, Directory.GetFileSystemEntries(project).Length);
    }

    [Fact]
    public void DeleteNeedsTheVersionThatWasListed()
    {
        var file = Write();
        var other = Write("4f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f");
        var version = store.List(Folder).Single(s => s.Id == Id).Version;
        File.AppendAllText(file, "{}\n");
        Assert.Throws<InvalidOperationException>(() => files.Delete(Folder, Id, version, false));
        Assert.True(File.Exists(file));
        files.Delete(Folder, Id, store.List(Folder).Single(s => s.Id == Id).Version, false);
        Assert.False(File.Exists(file));
        Assert.False(Directory.Exists(Path.Combine(project, Id)));
        Assert.True(File.Exists(other));
        Assert.Equal(2, Directory.GetFileSystemEntries(project).Length);
        Assert.Throws<InvalidOperationException>(() => files.Delete(Folder, "../" + Id, "", false));
    }

    [Fact]
    public void LinksAreLeftAlone()
    {
        Write(side: false);
        var elsewhere = Directory.CreateDirectory(Path.Combine(root, "elsewhere")).FullName;
        File.WriteAllText(Path.Combine(elsewhere, "keep.txt"), "x");
        using (var made = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("cmd.exe", $"/d /c mklink /J \"{Path.Combine(project, Id)}\" \"{elsewhere}\"") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true })!) made.WaitForExit();
        Assert.True(Directory.Exists(Path.Combine(project, Id)));
        Assert.Throws<InvalidOperationException>(() => files.Delete(Folder, Id, store.List(Folder).Single().Version, false));
        Assert.Throws<InvalidOperationException>(() => files.Move(Folder, Id, true));
        Assert.True(File.Exists(Path.Combine(elsewhere, "keep.txt")));
        Directory.Delete(Path.Combine(project, Id));
    }

    [Fact]
    public void ExportAndImportCopyWithoutReplacing()
    {
        var file = Write();
        var outside = Directory.CreateDirectory(Path.Combine(root, "out")).FullName;
        var target = Path.Combine(outside, Id + ".jsonl");
        files.Export(Folder, Id, false, target);
        Assert.Equal(File.ReadAllText(file), File.ReadAllText(target));
        Assert.True(File.Exists(Path.Combine(outside, Id, "subagents", "one.jsonl")));
        Assert.Throws<InvalidOperationException>(() => files.Export(Folder, Id, false, target));
        Assert.Throws<InvalidOperationException>(() => files.Export(Folder, Id, false, Path.Combine(project, "copy.jsonl")));
        Assert.Contains("already", files.Import(Folder, target));
        Assert.Null(files.Import(@"C:\work\new", target));
        Assert.Equal(Id, store.List(@"C:\work\new").Single().Id);
        Assert.True(File.Exists(Path.Combine(root, "config", "projects", SessionStore.EncodeFolder(@"C:\work\new"), Id, "subagents", "one.jsonl")));
        var foreign = Path.Combine(outside, "5f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f.jsonl");
        File.WriteAllText(foreign, Record(Id));
        Assert.Contains("not a Claude Code session", files.Import(Folder, foreign));
        File.WriteAllText(foreign, "{\"type\":\"session_meta\"}\n" + Record("5f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f"));
        Assert.Contains("not a Claude Code session", files.Import(Folder, foreign));
        Assert.Contains("not a session ID", files.Import(Folder, Path.Combine(outside, "notes.jsonl")));
        files.Move(Folder, Id, true);
        Assert.Contains("archive", files.Import(Folder, target));
    }
}
