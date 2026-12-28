using System;
using System.ComponentModel;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;

namespace ClaudeCode.Core;

internal sealed class BackgroundWork
{
    private readonly Func<string?> folder;
    private readonly Action<string> post;

    public BackgroundWork(Func<string?> folder, Action<string> post)
    {
        this.folder = folder;
        this.post = post;
    }

    public Task Run(Func<string, string?> work)
    {
        var current = folder();
        return current == null ? Task.CompletedTask : Try(() =>
        {
            if (work(current) is { } message) Post(current, message);
        });
    }

    public Task RunAnywhere(Func<string> work) => Try(() => post(work()));

    private Task Try(Action work) =>
        Task.Run(() =>
        {
            try
            {
                work();
            }
            catch (Exception error) when (IsExpected(error))
            {
                Fail(error.Message);
            }
        });

    public void Post(string from, string message)
    {
        if (folder() == from) post(message);
    }

    public void Fail(string text) => post(new JsonObject { ["kind"] = "error", ["text"] = text }.ToJsonString());

    public static bool IsExpected(Exception error) =>
        error is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or Win32Exception or ArgumentException;
}
