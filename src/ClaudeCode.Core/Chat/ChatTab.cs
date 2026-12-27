using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core;

public static class ChatTab
{
    public const string Name = "Claude Code";
    private const int Longest = 30;

    private static readonly Dictionary<string, (string Sign, string Words)> States = new Dictionary<string, (string, string)>
    {
        ["working"] = ("\u25D4", "Claude is working"),
        ["needs"] = ("\u25CF", "Claude needs you"),
        ["done"] = ("\u2713", "Claude is done"),
        ["error"] = ("\u26A0", "Claude stopped with an error"),
    };

    public static string Caption(string state, string title, bool several)
    {
        var name = several ? Short(OneLine(title)) : Name;
        return States.TryGetValue(state, out var known) ? known.Sign + " " + name : name;
    }

    public static string Tip(string state, string title)
    {
        var name = OneLine(title);
        return States.TryGetValue(state, out var known) ? name + "\n" + known.Words : name;
    }

    private static string Short(string name) => name.Length <= Longest ? name : name.Substring(0, Longest - 1).TrimEnd() + "\u2026";

    private static string OneLine(string title)
    {
        var name = Regex.Replace(title, @"[\s\p{C}]+", " ").Trim();
        return name.Length == 0 ? Name : name;
    }
}
