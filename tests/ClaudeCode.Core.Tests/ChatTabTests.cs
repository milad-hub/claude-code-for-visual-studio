using ClaudeCode.Core;
using Xunit;

public sealed class ChatTabTests
{
    [Theory]
    [InlineData("", "Claude Code")]
    [InlineData("working", "\u25D4 Claude Code")]
    [InlineData("needs", "\u25CF Claude Code")]
    [InlineData("done", "\u2713 Claude Code")]
    [InlineData("error", "\u26A0 Claude Code")]
    [InlineData("unknown", "Claude Code")]
    public void OneChatShowsItsStateBeforeTheName(string state, string caption) =>
        Assert.Equal(caption, ChatTab.Caption(state, "Fix the order total", false));

    [Fact]
    public void SeveralChatsShowTheirSessions()
    {
        Assert.Equal("\u25CF Fix the order total", ChatTab.Caption("needs", "Fix the order total", true));
        Assert.Equal("Claude Code", ChatTab.Caption("", " ", true));
    }

    [Fact]
    public void ANotificationHasTheStateAndTheNameAsPlainText()
    {
        Assert.Equal(
            """<toast><visual><binding template="ToastGeneric"><text>Claude needs you</text><text>Fix &lt;b&gt; &amp; "total"</text></binding></visual></toast>""",
            ChatTab.Notice("needs", "Fix <b>\u0001&\n\"total\"")
        );
        Assert.Contains("Claude is done</text><text>Claude Code", ChatTab.Notice("done", ""));
        Assert.Null(ChatTab.Notice("", "Fix the order total"));
    }

    [Fact]
    public void ALongOrOddNameIsShortened()
    {
        Assert.Equal("Fix the order total and all t\u2026", ChatTab.Caption("", "Fix the\r\norder\u202E total and all the other totals", true));
        Assert.Equal("Fix the order total and more\u2026", ChatTab.Caption("", "Fix the order total and more    of the totals", true));
    }

    [Fact]
    public void TheTipSaysItInWords()
    {
        Assert.Equal("Fix the order total\nClaude needs you", ChatTab.Tip("needs", "Fix the order total"));
        Assert.Equal("Claude Code", ChatTab.Tip("", ""));
    }
}
