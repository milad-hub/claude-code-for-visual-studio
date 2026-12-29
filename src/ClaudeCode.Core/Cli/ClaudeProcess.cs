using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

public sealed class ClaudeProcess : IDisposable
{
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    private readonly Process process;
    private readonly BlockingCollection<string> outgoing = new BlockingCollection<string>();
    private readonly StringBuilder errors = new StringBuilder();
    private int disposed;

    public ClaudeProcess(string executable, string arguments, string folder, Action<string> received, Action<int, string> exited)
        : this(WithCheckpoints(ClaudeCommand.Start(executable, arguments, folder)), ChildProcessJob.Add, received, exited)
    {
    }

    internal ClaudeProcess(ProcessStartInfo start, Action<Process> own, Action<string> received, Action<int, string> exited)
    {
        process = Process.Start(start) ?? throw new InvalidOperationException("The process did not start.");
        own(process);
        var reading = Run(() => Read(process.StandardOutput, received));
        var readingErrors = Run(() => Read(process.StandardError, KeepError));
        Run(Write);
        Ended = Run(() =>
        {
            Task.WaitAll(reading, readingErrors);
            process.WaitForExit();
            outgoing.CompleteAdding();
            if (Volatile.Read(ref disposed) == 0) exited(process.ExitCode, ErrorText());
        });
    }

    public int Id => process.Id;

    public Task Ended { get; }

    public void Send(string line)
    {
        try
        {
            outgoing.Add(line);
        }
        catch (InvalidOperationException)
        {
        }
    }

    internal void EndInput() => outgoing.CompleteAdding();

    public void Dispose()
    {
        if (Interlocked.Exchange(ref disposed, 1) != 0) return;
        outgoing.CompleteAdding();
        Run(() =>
        {
            if (!process.WaitForExit(3000)) ClaudeCommand.KillTree(process.Id);
        });
    }

    private static ProcessStartInfo WithCheckpoints(ProcessStartInfo start)
    {
        start.Environment["CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING"] = "true";
        return start;
    }

    private static Task Run(Action action) =>
        Task.Factory.StartNew(action, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);

    private void Read(StreamReader reader, Action<string> received)
    {
        while (reader.ReadLine() is { } line)
            try
            {
                if (line.Length > 0) received(line);
            }
            catch (Exception error) when (BackgroundWork.IsExpected(error))
            {
                KeepError(error.Message);
            }
    }

    private void Write()
    {
        try
        {
            using (var stream = process.StandardInput.BaseStream)
                foreach (var line in outgoing.GetConsumingEnumerable())
                {
                    var bytes = Utf8.GetBytes(line + "\n");
                    stream.Write(bytes, 0, bytes.Length);
                    stream.Flush();
                }
        }
        catch (IOException)
        {
        }
        catch (ObjectDisposedException)
        {
        }
    }

    private void KeepError(string line)
    {
        lock (errors)
        {
            errors.AppendLine(line);
            if (errors.Length > 4000) errors.Remove(0, errors.Length - 4000);
        }
    }

    private string ErrorText()
    {
        lock (errors) return errors.ToString().Trim();
    }
}
