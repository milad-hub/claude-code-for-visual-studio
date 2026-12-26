using System;

namespace ClaudeCode.Core;

public static class SharedContext
{
    public const int MaxText = 20_000;
    private const string End = "This may or may not be related to the current task.";

    public static bool Inside(string? folder, string? path) =>
        Real(folder) is { } root && Real(path) is { } file && file.StartsWith(root.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase);

    private static string? Real(string? path) => ProjectFiles.OnDrive(path) is { } full ? RealPath.Of(full) : null;

    public static string Opened(string path) => $"<ide_opened_file>The user opened the file {path} in the IDE. {End}</ide_opened_file>";

    public static string Selected(string path, int from, int to, string? text)
    {
        var shown = text == null || text.Length > MaxText ? ". The text is too long to include." : $":\n{text}\n";
        return $"<ide_selection>The user selected the lines {from} to {to} from {path}{shown}\n{End}</ide_selection>";
    }
}
