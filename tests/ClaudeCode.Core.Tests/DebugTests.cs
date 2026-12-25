using System.Text.Json.Nodes;
using ClaudeCode.Core;
using Xunit;

public sealed class DebugTests
{
    private static DebugStop Stop(string exception = "", int frames = 1, int threads = 1) => new()
    {
        Reason = "at a breakpoint",
        Exception = exception,
        StoppedThread = 10,
        ShownThread = 10,
        Threads = [.. Enumerable.Range(10, threads).Select(id => new DebugThread { Id = id, Name = id == 10 ? "Main Thread" : "" })],
        Frames = [.. Enumerable.Range(1, frames).Select(line => new DebugFrame { Function = "Shop.dll!Shop.Total(decimal)", File = line == 2 ? "" : @"C:\Work\Shop\Tax.cs", Line = line })],
    };

    [Fact]
    public void SaysWhereTheProgramStopped()
    {
        var text = DebugReport.Create(DebugMode.Stopped, Stop("System.InvalidOperationException", 2, 2), @"C:\Work\Shop").ToString();
        Assert.Equal(["The program is stopped by an exception of type System.InvalidOperationException. Values and the exception message are not part of this.", "Threads: 10 Main Thread (stopped here), 11", "Call stack of thread 10, newest first:", "#0 Shop.dll!Shop.Total(decimal) at Tax.cs(1)", "#1 Shop.dll!Shop.Total(decimal)"], text.Split('\n'));
        Assert.StartsWith("The program is stopped at a breakpoint.", DebugReport.Create(DebugMode.Stopped, Stop(), null).ToString());
    }

    [Theory]
    [InlineData(DebugMode.Off, "Visual Studio is not debugging.")]
    [InlineData(DebugMode.Running, "The program is running in the debugger")]
    public void ReadsNothingUnlessStopped(DebugMode mode, string expected)
    {
        var text = DebugReport.Create(mode, Stop(), null).ToString();
        Assert.StartsWith(expected, text);
        Assert.DoesNotContain("Tax.cs", text);
    }

    [Fact]
    public void LongListsAreCut()
    {
        var text = DebugReport.Create(DebugMode.Stopped, Stop(frames: 51, threads: 32), null).ToString();
        Assert.Contains("#49 ", text);
        Assert.DoesNotContain("#50 ", text);
        Assert.EndsWith("Older frames were left out.", text);
        Assert.Contains("and 2 more", text);
    }

    [Fact]
    public void AQuestionAboutAnExceptionNamesTheFirstFileThatExists()
    {
        var frames = new List<DebugFrame> { new DebugFrame { Function = "System.Convert.ToInt32(string)" }, new DebugFrame { Function = "Lib.Parse(string)", File = @"C:\build\Lib.cs", Line = 7 }, new DebugFrame { Function = "Shop.Total()", File = @"C:\Shop\Tax.cs", Line = 26 } };
        var asked = DebugReport.Asked("System.FormatException", frames, path => path == @"C:\Shop\Tax.cs");
        Assert.Equal("""{"kind":"crash","exception":"System.FormatException","file":{"name":"Tax.cs","path":"C:\\Shop\\Tax.cs","from":26,"to":26},"stack":["System.Convert.ToInt32(string)","Lib.Parse(string) in Lib.cs:7","Shop.Total() in Tax.cs:26"],"more":false}""", asked.ToJsonString());
        var many = DebugReport.Asked("", Enumerable.Repeat(frames[0], 21).ToList(), _ => true);
        Assert.Equal((20, true, true), (many["stack"]!.AsArray().Count, (bool)many["more"]!, many["file"] == null));
    }

    [Fact]
    public void TheThreadMustBeANumber()
    {
        Assert.Null(DebugReport.Thread([]));
        Assert.Equal(7, DebugReport.Thread(new JsonObject { ["thread"] = 7 }));
        Assert.Throws<ArgumentException>(() => DebugReport.Thread(new JsonObject { ["thread"] = "main" }));
    }
}
