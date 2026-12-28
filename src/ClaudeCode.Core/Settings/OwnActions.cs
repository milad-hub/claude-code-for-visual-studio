using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Encodings.Web;
using System.Text.Json;

namespace ClaudeCode.Core;

public sealed class OwnAction
{
    public string Name { get; set; } = "";
    public string Prompt { get; set; } = "";
}

public sealed class OwnActions
{
    public const int Most = 5;
    private const int LongestName = 40;
    private const int LongestPrompt = 10_000;
    private static readonly JsonSerializerOptions Format = new JsonSerializerOptions(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        WriteIndented = true,
    };
    private readonly string file;
    private (string Version, IReadOnlyList<OwnAction> Actions)? known;

    public OwnActions(string? file = null) =>
        this.file = file
            ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ClaudeCodeUnofficial", "own-actions.json");

    public event EventHandler? Saved;

    public IReadOnlyList<OwnAction> Read()
    {
        if (!File.Exists(file)) return Array.Empty<OwnAction>();
        try
        {
            var actions = JsonSerializer.Deserialize<OwnAction?[]>(File.ReadAllText(file), Format) ?? Array.Empty<OwnAction?>();
            return actions.OfType<OwnAction>().Where(action => Problem(action) == null).Take(Most).ToArray();
        }
        catch (JsonException error)
        {
            throw new IOException($"{file} is not valid JSON. Repair or delete it. {error.Message}", error);
        }
    }

    public IReadOnlyList<OwnAction> ForMenu()
    {
        if (!File.Exists(file)) return Array.Empty<OwnAction>();
        try
        {
            var version = SessionStore.Version(new FileInfo(file));
            if (known?.Version != version) known = (version, Read());
            return known.Value.Actions;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return Array.Empty<OwnAction>();
        }
    }

    public void Save(IReadOnlyList<OwnAction> actions)
    {
        if (actions.Count > Most) throw new ArgumentException($"There is room for {Most} actions.");
        var tidy = actions.Select(action => new OwnAction { Name = action.Name.Trim(), Prompt = action.Prompt.Replace("\r\n", "\n").Trim() }).ToArray();
        if (tidy.Select(Problem).FirstOrDefault(problem => problem != null) is { } wrong) throw new ArgumentException(wrong);
        Read();
        ClaudeSettings.Write(file, File.Exists(file) ? File.ReadAllText(file) : null, JsonSerializer.Serialize(tidy, Format) + "\n");
        Saved?.Invoke(this, EventArgs.Empty);
    }

    private static string? Problem(OwnAction action)
    {
        if (string.IsNullOrWhiteSpace(action.Name) || action.Name.Length > LongestName || action.Name.Any(char.IsControl))
            return $"Give the action a name of up to {LongestName} characters.";
        if (string.IsNullOrWhiteSpace(action.Prompt)) return "Write what Claude should do with the code.";
        return action.Prompt.Length > LongestPrompt ? "The prompt can have up to 10,000 characters." : null;
    }
}
