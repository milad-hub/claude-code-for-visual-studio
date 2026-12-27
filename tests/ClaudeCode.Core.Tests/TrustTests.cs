using ClaudeCode.Core;
using Xunit;

public sealed class TrustTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("claude-code-").FullName;

    public void Dispose() => Directory.Delete(root, true);

    [Fact]
    public void TheAccountFileIsReadAgainOnlyAfterAChange()
    {
        var account = Path.Combine(root, ".claude.json");
        const string yes = """{"projects":{"C:/shop":{"hasTrustDialogAccepted":true},"C:/other":{"hasTrustDialogAccepted":false}}}""";
        File.WriteAllText(account, yes);
        var trust = new FolderTrust(account, Path.Combine(root, "own.txt"));
        Assert.True(trust.IsTrusted(@"c:\Shop\"));
        Assert.False(trust.IsTrusted(@"C:\other"));
        using (new FileStream(account, FileMode.Open, FileAccess.Read, FileShare.None))
            Assert.True(trust.IsTrusted(@"C:\shop"));
        File.WriteAllText(account, "{}");
        Assert.False(trust.IsTrusted(@"C:\shop"));
        File.Delete(account);
        Assert.False(trust.IsTrusted(@"C:\shop"));
    }

    [Theory]
    [InlineData("start")]
    [InlineData("send")]
    [InlineData("undoChange")]
    [InlineData("openTerminal")]
    [InlineData("somethingNew")]
    [InlineData(null)]
    public void CommandsNeedATrustedFolder(string? kind) => Assert.True(FolderTrust.IsNeededFor(kind));

    [Theory]
    [InlineData("ready")]
    [InlineData("trust")]
    [InlineData("chooseFolder")]
    [InlineData("openLink")]
    [InlineData("chatState")]
    public void WhatLeadsToATrustedFolderWorksWithoutOne(string kind) => Assert.False(FolderTrust.IsNeededFor(kind));
}
