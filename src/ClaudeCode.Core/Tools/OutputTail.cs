namespace ClaudeCode.Core;

public static class OutputTail
{
    public const int MostCharacters = 100_000;

    public static (string Text, bool Cut) Of(string text)
    {
        var whole = text.Replace("\r\n", "\n").TrimEnd();
        if (whole.Length <= MostCharacters) return (whole, false);
        var tail = whole.Substring(whole.Length - MostCharacters);
        var next = tail.IndexOf('\n') + 1;
        return (tail.Substring(whole[whole.Length - MostCharacters - 1] == '\n' ? 0 : next), true);
    }
}
