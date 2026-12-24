using System;
using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace ClaudeCode.Core
{
    public sealed class ClaudeProcess : IDisposable
    {
        private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
        private readonly Process process;
        private readonly BlockingCollection<string> outgoing = new BlockingCollection<string>();
        private readonly StringBuilder errors = new StringBuilder();
        private int disposed;

        public ClaudeProcess(string executable, string arguments, string folder, Action<string> received, Action<int, string> exited)
        {
            var script = executable.EndsWith(".cmd", StringComparison.OrdinalIgnoreCase);
            var start = new ProcessStartInfo
            {
                FileName = script ? Path.Combine(Environment.SystemDirectory, "cmd.exe") : executable,
                Arguments = script ? $"/d /s /c \"\"{executable}\" {arguments}\"" : arguments,
                WorkingDirectory = folder,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardInput = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Utf8,
                StandardErrorEncoding = Utf8,
            };
            foreach (var name in new[] { "CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CLAUDE_CODE_SSE_PORT" })
                start.Environment.Remove(name);
            start.Environment["CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING"] = "true";
            process = Process.Start(start) ?? throw new InvalidOperationException("The claude process did not start.");
            ChildProcessJob.Add(process);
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

        public void Dispose()
        {
            if (Interlocked.Exchange(ref disposed, 1) != 0) return;
            outgoing.CompleteAdding();
            Run(() =>
            {
                if (!process.WaitForExit(3000)) Kill();
            });
        }

        private static Task Run(Action action) =>
            Task.Factory.StartNew(action, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);

        private static void Read(StreamReader reader, Action<string> received)
        {
            while (reader.ReadLine() is { } line)
                if (line.Length > 0)
                    received(line);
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

        private void Kill()
        {
            try
            {
                process.Kill();
            }
            catch (InvalidOperationException)
            {
            }
            catch (Win32Exception)
            {
            }
        }
    }
}
