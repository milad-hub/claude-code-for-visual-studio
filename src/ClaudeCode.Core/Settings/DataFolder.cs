using System;
using System.IO;

namespace ClaudeCode.Core;

public static class DataFolder
{
    public const string Name = "ClaudeCodeForVisualStudio";
    private const string OldName = "ClaudeCodeUnofficial";
    private static string name = Name;

    private static string Parent => Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

    public static string Of(string file) => Path.Combine(Parent, name, file);

    public static void Start() => name = Move(Parent);

    internal static string Move(string parent)
    {
        var place = Path.Combine(parent, Name);
        var old = Path.Combine(parent, OldName);
        if (Directory.Exists(place) || !Directory.Exists(old)) return Name;
        try
        {
            Directory.Move(old, place);
            return Name;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return Directory.Exists(place) ? Name : OldName;
        }
    }
}
