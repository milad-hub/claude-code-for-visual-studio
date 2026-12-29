using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Xml.Linq;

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

    public static string? Notice(string state, string title)
    {
        if (!States.TryGetValue(state, out var known)) return null;
        var words = new[] { known.Words, OneLine(title) }.Select(line => new XElement("text", line));
        var binding = new XElement("binding", new XAttribute("template", "ToastGeneric"), words);
        return new XElement("toast", new XElement("visual", binding)).ToString(SaveOptions.DisableFormatting);
    }

    private static string Short(string name) => name.Length <= Longest ? name : name.Substring(0, Longest - 1).TrimEnd() + "\u2026";

    private static string OneLine(string title)
    {
        var name = Regex.Replace(title, @"[\s\p{C}]+", " ").Trim();
        return name.Length == 0 ? Name : name;
    }
}
