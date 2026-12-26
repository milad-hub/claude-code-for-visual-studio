using ClaudeCode.Core;
using Xunit;

public sealed class TrustTests
{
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
    public void WhatLeadsToATrustedFolderWorksWithoutOne(string kind) => Assert.False(FolderTrust.IsNeededFor(kind));
}
