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
        var content = JsonNode.Parse(ClaudeProtocol.User("Fix it", new[] { new ImageAttachment("image/png", "AAAA") }, context: SharedContext.Opened(Order)))!["message"]!["content"]!.AsArray();
        Assert.Equal(3, content.Count);
        Assert.StartsWith("<ide_opened_file>", (string?)content[1]!["text"]);
        Assert.Equal("Fix it", (string?)content[2]!["text"]);
        Assert.Single(JsonNode.Parse(ClaudeProtocol.User("Fix it"))!["message"]!["content"]!.AsArray());
    }
}
