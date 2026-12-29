using ClaudeCode.Core;
using Xunit;

public sealed class GitChangesTests : IDisposable
{
    private static readonly string Git = ClaudeLocator.FindGit()!;
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;

    public void Dispose()
    {
        foreach (var file in new DirectoryInfo(root).GetFiles("*", SearchOption.AllDirectories)) file.Attributes = FileAttributes.Normal;
        Directory.Delete(root, true);
    }

    private void Do(string arguments) =>
        ClaudeCommand.Run(Git, $"-c user.name=Test -c user.email=test@example.invalid -c commit.gpgsign=false -c maintenance.auto=false -c core.autocrlf=false {arguments}", root);

    private void Write(string name, string text)
    {
        var path = Path.Combine(root, name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllText(path, text);
    }

    private void Commit(string subject)
    {
        Do("add -A");
        Do($"commit -q --no-verify -m \"{subject}\"");
    }

    private GitChanges Open(string folder = "") => GitChanges.Open(Path.Combine(root, folder), Git);

    [Fact]
    public void NamesStagedUnstagedAndNewFilesSeparately()
    {
        Do("init -q -b main");
        Write("both.txt", "1");
        Write("old name.txt", "a text that is long enough to be found again\n");
        Write("gone.txt", "1");
        Commit("first");
        Assert.Null(Open().Uncommitted());

        Do("mv \"old name.txt\" new.txt");
        Write("both.txt", "2");
        Do("add both.txt");
        Write("both.txt", "3");
        File.Delete(Path.Combine(root, "gone.txt"));
        Write("src/@über $(x) 'a'.txt", "something else");

        var item = Open("src").Uncommitted()!;
        Assert.Equal("staged", item.Kind);
        Assert.Equal("Uncommitted changes, 4 files", item.Name);
        Assert.Contains("\nStaged:\nM both.txt\nR old name.txt -> new.txt\n\nNot staged:\nM both.txt\nD gone.txt\n\nNew, not in Git yet:\nsrc/", item.Text);
        Assert.Contains("Branch: main\n", item.Text);
        Do("add -A");
        Assert.Contains("A src/@über $(x) 'a'.txt\n", Open().Uncommitted()!.Text);
    }

    [Fact]
    public void ListsConflictsOnTheirOwn()
    {
        Do("init -q -b main");
        Write("a.txt", "1\n");
        Commit("first");
        Do("checkout -q -b other");
        Write("a.txt", "2\n");
        Commit("second");
        Do("checkout -q main");
        Write("a.txt", "3\n");
        Commit("third");
        Assert.ThrowsAny<IOException>(() => Do("merge -q other"));

        var item = Open().Uncommitted()!;
        Assert.Equal("uncommitted", item.Kind);
        Assert.Contains("\nIn conflict:\na.txt\n", item.Text);
        Assert.DoesNotContain("Staged", item.Text);
    }

    [Fact]
    public void OffersTheBranchAndTheLastCommits()
    {
        Do("init -q -b main");
        for (var i = 0; i < 11; i++)
        {
            Write("a.txt", $"{i}");
            Commit($"step {i}");
        }
        Assert.DoesNotContain(Open().Items(), item => item.Kind == "branch");

        Do("checkout -q -b feat/tea");
        Write("tea.txt", "1");
        Commit("add tea @here");
        Do("config diff.external does-not-exist");

        var items = Open().Items();
        Assert.Equal(["branch", .. Enumerable.Repeat("commit", 10)], items.Select(item => item.Kind));
        Assert.Equal(("Changes of feat/tea, 1 file", "Since main"), (items[0].Name, items[0].Detail));
        Assert.Contains("Committed since main, 1 commit:\nA tea.txt\n", items[0].Text);
        Assert.Equal("add tea @here", items[1].Detail);
        Assert.Matches("^Commit [0-9a-f]{7}$", items[1].Name);
    }

    [Fact]
    public void ANewRepositoryHasOnlyNewFiles()
    {
        Do("init -q -b main");
        Write("a.txt", "1");
        Assert.Equal("uncommitted", Assert.Single(Open().Items()).Kind);
    }

    [Fact]
    public void SaysWhatIsMissing()
    {
        Assert.Contains("is not in a Git repository", Assert.Throws<IOException>(() => Open()).Message);
        Assert.Contains("git was not found", Assert.Throws<IOException>(() => GitChanges.Open(root, null)).Message);
    }

    [Fact]
    public void KnowsWhichFilesAreInside()
    {
        Do("init -q");
        var git = Open();
        Assert.True(git.Contains(Path.Combine(git.Root, "a.txt")));
        Assert.False(git.Contains(git.Root + "-other\\a.txt"));
    }
}
