using ClaudeCode.Core;
using Xunit;

public sealed class WorktreeTests : IDisposable
{
    private const string Id = "3f0f3c3e-8a0c-4d7b-9d0d-0a1b2c3d4e5f";
    private static readonly string Git = ClaudeLocator.FindGit()!;
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;
    private readonly string shop;

    public WorktreeTests()
    {
        shop = Directory.CreateDirectory(Path.Combine(root, "my shop")).FullName;
        Do("init -q -b main");
        Directory.CreateDirectory(Path.Combine(shop, "src"));
        File.WriteAllText(Path.Combine(shop, "src", "Shop.slnx"), "<Solution />");
        Do("add -A");
        Do("commit -q --no-verify -m first");
    }

    public void Dispose()
    {
        foreach (var file in new DirectoryInfo(root).GetFiles("*", SearchOption.AllDirectories)) file.Attributes = FileAttributes.Normal;
        for (var i = 0; i < 40; i++)
            try
            {
                Directory.Delete(root, true);
                return;
            }
            catch (IOException)
            {
                Thread.Sleep(100);
            }
    }

    private string Do(string arguments, string? folder = null) =>
        ClaudeCommand.Run(Git, $"-c user.name=Test -c user.email=test@example.invalid -c commit.gpgsign=false -c maintenance.auto=false -c core.autocrlf=false {arguments}", folder ?? shop);

    private string Add(string name)
    {
        var tree = Worktrees.Folder(shop, name);
        Do($"worktree add -q -b worktree-{name} \"{tree}\"");
        return tree;
    }

    private string Claude(string script)
    {
        var command = Path.Combine(root, "claude.cmd");
        File.WriteAllText(command, $"@echo off\r\n{script}\r\n");
        return command;
    }

    [Theory]
    [InlineData("tax-fix", true)]
    [InlineData("v1.2_b", true)]
    [InlineData("", false)]
    [InlineData("-x", false)]
    [InlineData("a b", false)]
    [InlineData("a..b", false)]
    [InlineData("a.", false)]
    [InlineData("a.lock", false)]
    [InlineData("..\\out", false)]
    [InlineData("a&calc", false)]
    [InlineData("a\n", false)]
    public void NamesAreSafeForFoldersAndBranches(string name, bool good) => Assert.Equal(good, Worktrees.IsName(name));

    [Fact]
    public void ClaudeMakesTheCopyInTheRepositoryAlsoFromAFolderInIt()
    {
        var claude = Claude($"\"{Git}\" worktree add -q -b worktree-%3 \".claude/worktrees/%3\"\r\necho {{\"type\":\"control_response\"}}\r\nset /p x=");
        var tree = Worktrees.Make(claude, Path.Combine(shop, "src"), "tax-fix", _ => true);
        Assert.Equal(Path.Combine(shop, ".claude", "worktrees", "tax-fix"), tree);
        Assert.Equal(("tax-fix", shop), (Worktrees.NameOf(tree), Worktrees.Repository(Path.Combine(tree, "src"))));
        Assert.Equal(tree, Worktrees.Make("missing.exe", tree, "tax-fix", _ => true));
        Assert.Equal(Path.Combine(tree, "src", "Shop.slnx"), Worktrees.SolutionIn(tree, Path.Combine(shop, "src", "Shop.slnx")));
        Assert.Equal(tree, Worktrees.SolutionIn(tree, Path.Combine(shop, "New.slnx")));
        Assert.Equal(tree, Worktrees.SolutionIn(tree, null));
    }

    [Fact]
    public void AReasonIsGivenWhenThereIsNoCopy()
    {
        Assert.Contains("no commits", Assert.Throws<IOException>(() => Worktrees.Make(Claude("echo no commits yet 1>&2\r\nexit 1"), shop, "one", _ => true)).Message);
        Assert.Contains("another folder", Assert.Throws<IOException>(() => Worktrees.Make(Claude("echo {\"type\":\"control_response\"}"), shop, "two", _ => true)).Message);
        var asked = new List<string>();
        var part = Assert.Throws<InvalidOperationException>(() => Worktrees.Make(Claude("exit 1"), Path.Combine(shop, "src"), "three", folder =>
        {
            asked.Add(folder);
            return folder != shop;
        }));
        Assert.Contains("trust it first", part.Message);
        Assert.Equal([shop], asked);
        Assert.Throws<ArgumentException>(() => Worktrees.Make(Claude("exit 1"), shop, "a & b", _ => true));
    }

    [Fact]
    public void ACleanCopyIsRemovedWithItsBranch()
    {
        var tree = Add("clean");
        Do($"worktree lock --reason \"claude session clean (pid 999999)\" \"{tree}\"");
        Assert.Equal((0, 0), (Worktrees.Remove(tree, 0, Git).Files, Worktrees.Of(shop).Count));
        Assert.DoesNotContain("worktree-clean", Do("branch"));
    }

    [Fact]
    public void FilesGoOnlyWhenTheyWereCountedAndCommitsStayOnTheirBranch()
    {
        var tree = Add("work");
        File.WriteAllText(Path.Combine(tree, "a.txt"), "1");
        Do("add -A", tree);
        Do("commit -q --no-verify -m second", tree);
        File.WriteAllText(Path.Combine(tree, "b.txt"), "1");
        Directory.CreateDirectory(Path.Combine(tree, "new"));
        File.WriteAllText(Path.Combine(tree, "new", "c.txt"), "1");
        var work = Worktrees.Unsaved(tree, Git);
        Assert.Equal((2, 1, "worktree-work"), (work.Files, work.Commits, work.Branch));
        Assert.Contains("changed just now", Assert.Throws<InvalidOperationException>(() => Worktrees.Remove(tree, 1, Git)).Message);
        Assert.True(File.Exists(Path.Combine(tree, "b.txt")));
        Worktrees.Remove(tree, 2, Git);
        Assert.False(Directory.Exists(tree));
        Assert.Contains("worktree-work", Do("branch"));
    }

    [Fact]
    public void ACopyInUseOrLockedByTheUserStays()
    {
        var tree = Add("kept");
        Do($"worktree lock --reason \"on a stick\" \"{tree}\"");
        Assert.Contains("on a stick", Assert.Throws<InvalidOperationException>(() => Worktrees.Remove(tree, 0, Git)).Message);
        Do("checkout -q --detach", tree);
        Do("commit -q --no-verify --allow-empty -m loose", tree);
        Assert.Contains("on no branch", Assert.Throws<InvalidOperationException>(() => Worktrees.Remove(tree, 0, Git)).Message);
        Assert.Throws<InvalidOperationException>(() => Worktrees.Remove(shop, 0, Git));
        var used = Add("used");
        using (File.OpenRead(Path.Combine(used, "src", "Shop.slnx")))
            Assert.Contains("Another program", Assert.Throws<InvalidOperationException>(() => Worktrees.Remove(used, 0, Git)).Message);
        Assert.True(File.Exists(Path.Combine(used, "src", "Shop.slnx")));
        Assert.True(Directory.Exists(tree) && Directory.Exists(shop));
    }

    [Fact]
    public void SessionsOfAllCopiesAreFoundFromEveryFolder()
    {
        var store = new SessionStore(root);
        string tree = Add("tax_fix"), gone = Worktrees.Folder(shop, "old");
        var ids = new[] { Id, "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222" };
        foreach (var (folder, id) in new[] { shop, tree, gone }.Zip(ids))
        {
            var project = Directory.CreateDirectory(Path.Combine(root, "projects", SessionStore.EncodeFolder(folder))).FullName;
            File.WriteAllText(Path.Combine(project, id + ".jsonl"), "{\"type\":\"ai-title\",\"aiTitle\":\"One\"}\n");
        }
        Assert.Equal([shop, tree, gone], store.Places(shop));
        Assert.Equal(tree, store.Place(shop, ids[1]));
        Assert.Equal(new[] { true, true, false }, ids.Select(id => store.Has(shop, id)));
        Assert.Null(store.Place(shop, "../notes"));
        Assert.Equal([shop, tree], store.Places(shop, true));
        Assert.Equal([tree], store.Places(tree));
    }

    [Fact]
    public void ACopyIsTrustedWithItsRepositoryAndKeepsToItself()
    {
        var tree = Add("own");
        var trust = new FolderTrust(Path.Combine(root, "none.json"), Path.Combine(root, "own.txt"));
        Assert.False(trust.IsTrusted(tree));
        trust.Trust(shop);
        Assert.True(trust.IsTrusted(tree));
        Assert.False(BuildReport.Belongs(shop, tree));
        Assert.True(BuildReport.Belongs(Path.Combine(tree, "src"), tree));
        Assert.Equal(["src/Shop.slnx"], new ProjectFiles().Find(shop, "Shop.slnx"));
        Assert.Equal(["src/Shop.slnx"], new ProjectFiles().Find(tree, "Shop.slnx"));
    }
}
