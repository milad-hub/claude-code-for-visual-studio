using System.Diagnostics;
using System.Globalization;
using ClaudeCode.Core;
using Xunit;

public sealed class ProcessTests : IDisposable
{
    private static readonly string Node = Environment.GetEnvironmentVariable("PATH")!.Split(';').Select(p => Path.Combine(p.Trim('"'), "node.exe")).First(File.Exists);
    private readonly string file = Path.Combine(Path.GetTempPath(), $"claude-code-{Guid.NewGuid():N}.js");

    public void Dispose() => File.Delete(file);

    private string Script(string code)
    {
        File.WriteAllText(file, code);
        return $"\"{file}\"";
    }

    [Fact]
    public void ErrorTextMayComeLaterThanTheEndOfACommand()
    {
        var folder = Directory.CreateTempSubdirectory("claude-code-").FullName;
        File.WriteAllText(Path.Combine(folder, "late.js"), """
            require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 2500)'], { cwd: require('os').tmpdir(), stdio: ['ignore', 'ignore', 2], detached: true }).unref();
            require('fs').writeSync(1, 'done');
            process.exit(0);
            """);
        Assert.Equal("done", ClaudeCommand.Run(Node, "late.js", folder));
        Directory.Delete(folder, true);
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
    public async Task ALineThatCannotBeHandledDoesNotStopTheNextOnes()
    {
        var next = new TaskCompletionSource();
        var exit = new TaskCompletionSource<string>();
        using var process = new ClaudeProcess(Node, Script("console.log('bad\\ngood')"), Path.GetTempPath(), line => { if (line == "bad") throw new ArgumentException("odd line"); next.TrySetResult(); }, (_, e) => exit.TrySetResult(e));
        await next.Task.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Contains("odd line", await exit.Task.WaitAsync(TimeSpan.FromSeconds(10)));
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
    public async Task AFileInTheProjectNeverRunsInPlaceOfNode()
    {
        Environment.SetEnvironmentVariable("NoDefaultCurrentDirectoryInExePath", null);
        var folder = Directory.CreateTempSubdirectory("claude-code-");
        try
        {
            var project = folder.CreateSubdirectory("project").FullName;
            var claude = Path.Combine(folder.FullName, "claude.cmd");
            File.WriteAllText(Path.Combine(project, "node.cmd"), "@echo planted\r\n");
            File.WriteAllText(claude, "@echo off\r\n\"node\" -p 6*7\r\n");
            var said = new TaskCompletionSource<string>();
            using var process = new ClaudeProcess(claude, "", project, line => said.TrySetResult(line), (_, e) => said.TrySetException(new Exception(e)));
            Assert.Equal("42", await said.Task.WaitAsync(TimeSpan.FromSeconds(10)));
            Assert.Equal("42", ClaudeCommand.Run(claude, "", project).Trim());
            await process.Ended.WaitAsync(TimeSpan.FromSeconds(10));
        }
        finally
        {
            folder.Delete(true);
        }
    }

    [Fact]
    public async Task DisposeAlsoEndsWhatAScriptStarted()
    {
        var command = Path.ChangeExtension(file, ".cmd");
        try
        {
            File.WriteAllText(command, $"@echo off\r\n\"{Node}\" {Script("console.log(process.pid);setInterval(()=>{},1000)")}\r\n");
            var started = new TaskCompletionSource<int>();
            var process = new ClaudeProcess(command, "", Path.GetTempPath(), line => started.TrySetResult(int.Parse(line, CultureInfo.InvariantCulture)), (_, _) => { });
            using var child = Process.GetProcessById(await started.Task.WaitAsync(TimeSpan.FromSeconds(10)));
            process.Dispose();
            await process.Ended.WaitAsync(TimeSpan.FromSeconds(10));
            Assert.True(child.HasExited);
        }
        finally
        {
            File.Delete(command);
        }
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
