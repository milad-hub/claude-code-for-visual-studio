using System.Diagnostics;
using AgentSession.Core;
using Xunit;

public sealed class ProcessTests : IDisposable
{
    private static readonly string Node = Environment.GetEnvironmentVariable("PATH")!.Split(';').Select(p => Path.Combine(p.Trim('"'), "node.exe")).First(File.Exists);
    private readonly string file = Path.Combine(Path.GetTempPath(), $"agent-session-{Guid.NewGuid():N}.js");

    public void Dispose() => File.Delete(file);

    private string Script(string code)
    {
        File.WriteAllText(file, code);
        return $"\"{file}\"";
    }

    [Fact]
    public async Task LargeTrafficInBothDirectionsDoesNotBlock()
    {
        var count = 0;
        var done = new TaskCompletionSource();
        var echo = Script("require('readline').createInterface({input:process.stdin}).on('line',l=>process.stdout.write('x'.repeat(200000)+l.length+'\\n'))");
        using var process = new ClaudeProcess(Node, echo, Path.GetTempPath(), _ => { if (Interlocked.Increment(ref count) == 200) done.TrySetResult(); }, (_, e) => done.TrySetException(new Exception(e)));
        var clock = Stopwatch.StartNew();
        for (var i = 0; i < 200; i++) process.Send(new string('y', 200000));
        Assert.True(clock.ElapsedMilliseconds < 1000);
        await done.Task.WaitAsync(TimeSpan.FromSeconds(30));
    }

    [Fact]
    public async Task ReportsACrashWithItsMessage()
    {
        var exit = new TaskCompletionSource<(int, string)>();
        using var process = new ClaudeProcess(Node, Script("console.error('not signed in');process.exit(3)"), Path.GetTempPath(), _ => { }, (c, e) => exit.TrySetResult((c, e)));
        Assert.Equal((3, "not signed in"), await exit.Task.WaitAsync(TimeSpan.FromSeconds(10)));
        process.Send("ignored");
    }

    [Fact]
    public async Task DisposeEndsAProcessThatIgnoresItsInput()
    {
        var reported = false;
        var process = new ClaudeProcess(Node, Script("setInterval(()=>{},1000)"), Path.GetTempPath(), _ => { }, (_, _) => reported = true);
        using var child = Process.GetProcessById(process.Id);
        process.Dispose();
        process.Dispose();
        await child.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(10));
        Assert.False(reported);
    }
}
