using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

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

    internal TurnChange(FileChange change, bool created, string note, byte[]? original, byte[]? current, IReadOnlyList<ChangePart> parts)
    {
        Change = change;
        Created = created;
        Note = note;
        this.original = original;
        this.current = current;
        Parts = parts;
    }

    public FileChange Change { get; }
    public bool Created { get; }
    public string Note { get; }
    public IReadOnlyList<ChangePart> Parts { get; }
    public bool CanUndo => Note.Length == 0;

    public void Undo(Action<string> recycle)
    {
        var name = Ready();
        if (Created) recycle(Change.Path);
        else Write(name, original!);
    }

    public void Undo(int part, Action<string> recycle)
    {
        if (part < 0 || part >= Parts.Count || Parts[part].Undone) throw new InvalidOperationException("This change is already undone.");
        if (Parts.Count(p => !p.Undone) == 1)
        {
            Undo(recycle);
            return;
        }
        var name = Ready();
        if (Text(original!) is not { } old || Text(current!) is not { } now)
            throw new InvalidOperationException($"{name} was not undone: its encoding allows only Undo file.");
        Write(name, Encoding.UTF8.GetBytes(ChangeParts.Without(Parts[part], old, now)));
    }

    private string Ready()
    {
        var name = Path.GetFileName(Change.Path);
        if (!CanUndo)
            throw new InvalidOperationException($"{name} was not undone: {Note}.");
        if (!IsAsLeft())
            throw new InvalidOperationException($"{name} was not undone: changed since.");
        if (!Created && (File.GetAttributes(Change.Path) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidOperationException($"{name} was not undone: it is a link.");
        return name;
    }

    private static string? Text(byte[] bytes)
    {
        var text = Encoding.UTF8.GetString(bytes);
        return Encoding.UTF8.GetBytes(text).SequenceEqual(bytes) && text.IndexOf('\0') < 0 ? text : null;
    }

    private bool IsAsLeft() => File.Exists(Change.Path) && File.ReadAllBytes(Change.Path).SequenceEqual(current!);

    private void Write(string name, byte[] bytes)
    {
        var draft = $"{Change.Path}.{Guid.NewGuid():N}.tmp";
        try
        {
            File.WriteAllBytes(draft, bytes);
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
