using System;
using System.Collections.Generic;
using System.Linq;

namespace ClaudeCode.Core;

internal sealed class EditedFiles
{
    private static readonly HashSet<EditedFiles> Working = new HashSet<EditedFiles>();
    private readonly HashSet<string> paths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

    public string Chat { get; set; } = "";

    public string? Add(string path)
    {
        lock (Working)
        {
            var other = Working.FirstOrDefault(chat => chat != this && chat.paths.Contains(path));
            paths.Add(path);
            Working.Add(this);
            return other?.Chat;
        }
    }

    public void Clear()
    {
        lock (Working)
        {
            paths.Clear();
            Working.Remove(this);
        }
    }
}
