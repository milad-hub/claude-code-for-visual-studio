using System.Diagnostics;
using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class SharedContextTests
{
    private const string Order = @"C:\Work\Shop\Order.cs";

    [Theory]
    [InlineData(@"C:\Work\Shop", Order, true)]
    [InlineData(@"c:\work\shop\", Order, true)]
    [InlineData(@"C:\Work\Sho", Order, false)]
    [InlineData(@"C:\Work\Shop", @"C:\Work\Shop\..\secrets.txt", false)]
    [InlineData(@"C:\Work\Shop", @"\\server\share\a.cs", false)]
    [InlineData(null, Order, false)]
    [InlineData(@"C:\Work\Shop", null, false)]
    public void OnlyFilesOfTheChatFolderAreShared(string? folder, string? path, bool inside) => Assert.Equal(inside, SharedContext.Inside(folder, path));

    [Fact]
    public void AFileBehindALinkBelongsToTheFolderItIsReallyIn()
    {
        var root = Directory.CreateTempSubdirectory("claude-code-").FullName;
        string chat = Path.Combine(root, "chat"), other = Path.Combine(root, "other"), link = Path.Combine(chat, "link"), alias = Path.Combine(root, "alias");
        try
        {
            foreach (var folder in new[] { chat, other }) File.WriteAllText(Path.Combine(Directory.CreateDirectory(folder).FullName, "a.cs"), "");
            Link(link, other);
            Link(alias, chat);
            Assert.True(SharedContext.Inside(chat, Path.Combine(chat, "a.cs")));
            Assert.True(SharedContext.Inside(chat, Path.Combine(chat, "deleted", "a.cs")));
            Assert.False(SharedContext.Inside(chat, Path.Combine(link, "a.cs")));
            Assert.False(SharedContext.Inside(chat, Path.Combine(link, "deleted.cs")));
            Assert.True(SharedContext.Inside(alias, Path.Combine(alias, "a.cs")));
            Assert.True(SharedContext.Inside(alias, Path.Combine(chat, "a.cs")));
        }
        finally
        {
            foreach (var folder in new[] { link, alias }.Where(Directory.Exists)) Directory.Delete(folder);
            Directory.Delete(root, true);
        }
    }

    private static void Link(string link, string target)
    {
        using var made = Process.Start(new ProcessStartInfo("cmd.exe", $"/d /c mklink /J \"{link}\" \"{target}\"") { CreateNoWindow = true, RedirectStandardOutput = true })!;
        made.WaitForExit();
        Assert.Equal(0, made.ExitCode);
    }

    [Fact]
    public void ASelectionKeepsItsTextUpToTheLimit()
    {
        Assert.Contains($"lines 3 to 4 from {Order}:\nvar p = @\"C:\\x\";\n", SharedContext.Selected(Order, 3, 4, "var p = @\"C:\\x\";"));
        Assert.Contains(new string('a', SharedContext.MaxText), SharedContext.Selected(Order, 3, 4, new string('a', SharedContext.MaxText)));
        var large = SharedContext.Selected(Order, 3, 900, new string('a', SharedContext.MaxText + 1));
        Assert.Contains("lines 3 to 900", large);
        Assert.DoesNotContain("aaa", large);
        Assert.Contains("too long", SharedContext.Selected(Order, 3, 900, null));
    }

    [Fact]
    public void TheSharedPartIsABlockOfItsOwnBeforeTheMessage()
    {
        var content = JsonNode.Parse(ClaudeProtocol.User("Fix it", new[] { new ImageAttachment("image/png", "AAAA") }, before: new[] { SharedContext.Opened(Order) }))!["message"]!["content"]!.AsArray();
        Assert.Equal(3, content.Count);
        Assert.StartsWith("<ide_opened_file>", (string?)content[1]!["text"]);
        Assert.Equal("Fix it", (string?)content[2]!["text"]);
        Assert.Single(JsonNode.Parse(ClaudeProtocol.User("Fix it"))!["message"]!["content"]!.AsArray());
    }
}
