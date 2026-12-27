using ClaudeCode.Core;
using Xunit;

public sealed class OpenChatsTests : IDisposable
{
    private const string Shop = @"C:\Work\Shop";
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;

    public void Dispose() => Directory.Delete(root, true);

    [Fact]
    public void ChatsAreThereAgainAfterARestart()
    {
        using (var before = new OpenChats(root))
        {
            before.Keep(Shop, 0, "one", false);
            before.Keep(Shop, 2, "two", true);
            before.Keep(@"C:\Work\Depot", 1, "three", false);
        }
        using var after = new OpenChats(root);
        Assert.Equal(new[] { (0, "one", false), (2, "two", true) }, after.In(@"c:\work\SHOP").Select(chat => (chat.Window, chat.Session, chat.Editor)));
        Assert.Equal("three", after.Session(@"C:\Work\Depot", 1));
        Assert.Null(after.Session(Shop, 1));
        Assert.Equal(new[] { 0, 1, 2 }, after.Windows().Order());
    }

    [Fact]
    public void AnotherSessionReplacesTheOldOneAndANewChatIsNotKept()
    {
        using (var before = new OpenChats(root))
        {
            before.Keep(Shop, 0, "a session with a long name", false);
            before.Keep(Shop, 0, "short", true);
            before.Keep(Shop, 1, "closed", false);
            before.Keep(Shop, 1, "", false);
            before.Keep(Shop, 3, "", false);
        }
        using var after = new OpenChats(root);
        var chat = Assert.Single(after.In(Shop));
        Assert.Equal((0, "short", true), (chat.Window, chat.Session, chat.Editor));
    }

    [Fact]
    public void ASecondVisualStudioGetsNothingAndChangesNothing()
    {
        using var first = new OpenChats(root);
        first.Keep(Shop, 0, "one", false);
        using (var second = new OpenChats(root))
        {
            Assert.Empty(second.In(Shop));
            second.Keep(Shop, 0, "two", false);
            Assert.Equal("two", second.Session(Shop, 0));
            Assert.Equal(new[] { 0 }, second.Windows());
        }
        first.Dispose();
        using var later = new OpenChats(root);
        Assert.Equal("one", later.Session(Shop, 0));
    }

    [Theory]
    [InlineData("")]
    [InlineData("{")]
    [InlineData("null")]
    [InlineData("""{"Window":1}""")]
    [InlineData("""[null,{"Window":1},{"Window":2,"Session":null}]""")]
    public void ADamagedFileIsAnEmptyList(string text)
    {
        using (var before = new OpenChats(root)) before.Keep(Shop, 0, "one", false);
        File.WriteAllText(Assert.Single(Directory.GetFiles(root)), text);
        using var after = new OpenChats(root);
        Assert.Empty(after.In(Shop));
        after.Keep(Shop, 0, "two", false);
        Assert.Equal("two", after.Session(Shop, 0));
    }

    [Fact]
    public void ListsThatWereNotUsedForThirtyDaysAreDeleted()
    {
        using (var before = new OpenChats(root)) before.Keep(Shop, 0, "one", false);
        File.SetLastWriteTimeUtc(Assert.Single(Directory.GetFiles(root)), DateTime.UtcNow.AddDays(-31));
        using (var after = new OpenChats(root)) Assert.Empty(after.In(Shop));
    }

    [Fact]
    public void OpeningAFolderCountsAsUse()
    {
        using (var before = new OpenChats(root)) before.Keep(Shop, 0, "one", false);
        var file = Assert.Single(Directory.GetFiles(root));
        File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddDays(-29));
        using (var after = new OpenChats(root)) Assert.Equal("one", after.Session(Shop, 0));
        Assert.True(DateTime.UtcNow - File.GetLastWriteTimeUtc(file) < TimeSpan.FromDays(1));
    }
}
