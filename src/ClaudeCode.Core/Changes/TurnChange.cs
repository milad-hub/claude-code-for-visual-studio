using System;
using System.IO;
using System.Linq;

namespace ClaudeCode.Core;

public sealed class Backup
{
    public Backup(string path, DateTimeOffset time, string? file)
    {
        Path = path;
        Time = time;
        File = file;
    }

    public string Path { get; }
    public DateTimeOffset Time { get; }
    public string? File { get; }
}

public sealed class TurnChange
{
    private readonly byte[]? original;
    private readonly byte[]? current;

    internal TurnChange(FileChange change, bool created, string note, byte[]? original, byte[]? current)
    {
        Change = change;
        Created = created;
        Note = note;
        this.original = original;
        this.current = current;
    }

    public FileChange Change { get; }
    public bool Created { get; }
    public string Note { get; }
    public bool CanUndo => Note.Length == 0;

    public void Undo(Action<string> recycle)
    {
        var name = Path.GetFileName(Change.Path);
        if (!CanUndo)
            throw new InvalidOperationException($"{name} was not undone: {Note}.");
        if (!IsAsLeft())
            throw new InvalidOperationException($"{name} was not undone: changed since.");
        if (Created)
            recycle(Change.Path);
        else if ((File.GetAttributes(Change.Path) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidOperationException($"{name} was not undone: it is a link.");
        else
            Restore(name);
    }

    private bool IsAsLeft() => File.Exists(Change.Path) && File.ReadAllBytes(Change.Path).SequenceEqual(current!);

    private void Restore(string name)
    {
        var draft = $"{Change.Path}.{Guid.NewGuid():N}.tmp";
        try
        {
            File.WriteAllBytes(draft, original!);
            using (new FileStream(Change.Path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete))
            {
                if (!IsAsLeft()) throw new InvalidOperationException($"{name} was not undone: changed since.");
                File.Replace(draft, Change.Path, null);
            }
        }
        finally
        {
            File.Delete(draft);
        }
    }
}
