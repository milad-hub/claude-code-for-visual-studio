using ClaudeCode.Core;
using Xunit;

public sealed class OutputTailTests
{
    [Fact]
    public void ShortOutputStaysWhole() => Assert.Equal(("  one\ntwo", false), OutputTail.Of("  one\r\ntwo\r\n\r\n"));

    [Fact]
    public void LongOutputLosesItsFirstLines()
    {
        var line = new string('x', 98) + "\n";
        var (text, cut) = OutputTail.Of(string.Concat(Enumerable.Repeat(line, 2000)) + "last");
        Assert.True(cut);
        Assert.EndsWith("\nlast", text);
        Assert.InRange(text.Length, OutputTail.MostCharacters - 99, OutputTail.MostCharacters);
        Assert.StartsWith(line, text);
    }

    [Fact]
    public void ACutBetweenTwoLinesKeepsTheNextLine()
    {
        var kept = "first\n" + new string('x', OutputTail.MostCharacters - 6);
        Assert.Equal((kept, true), OutputTail.Of("gone\n" + kept));
    }

    [Fact]
    public void OneEndlessLineKeepsItsEnd()
    {
        var (text, cut) = OutputTail.Of(new string('x', OutputTail.MostCharacters + 5) + "end");
        Assert.True(cut);
        Assert.Equal(OutputTail.MostCharacters, text.Length);
        Assert.EndsWith("end", text);
    }
}
