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

    public void Run(Func<string, string?> work)
    {
        var current = folder();
        if (current == null) return;
        Task.Run(() =>
        {
            try
            {
                if (work(current) is { } message) post(message);
            }
            catch (Exception error) when (IsExpected(error))
            {
                Fail(error.Message);
            }
        });
    }

    public void Fail(string text) => post(new JsonObject { ["kind"] = "error", ["text"] = text }.ToJsonString());

    public static bool IsExpected(Exception error) =>
        error is IOException || error is UnauthorizedAccessException || error is JsonException || error is InvalidOperationException || error is Win32Exception || error is ArgumentException;
}
