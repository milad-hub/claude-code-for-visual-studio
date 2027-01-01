using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal static class Attachments
{
    private const int MaxEmbedded = 5 * 1024 * 1024;
    private const int MostItems = 20;

    public static JsonObject? Added(IReadOnlyCollection<string> paths, Action<string> fail)
    {
        var files = Read(paths.Take(MostItems), fail);
        if (files.Count == 0) return null;
        return new JsonObject { ["kind"] = "code", ["action"] = "add", ["files"] = files, ["more"] = Math.Max(0, paths.Count - MostItems) };
    }

    public static JsonArray Read(IEnumerable<string> names, Action<string> fail)
    {
        var files = new JsonArray();
        try
        {
            foreach (var name in names)
            {
                var file = name.Length > 3 ? name.TrimEnd('\\') : name;
                var attached = new JsonObject { ["name"] = Path.GetFileName(file), ["path"] = file };
                if (EmbeddedType(file) is { } type && File.Exists(file) && new FileInfo(file).Length <= MaxEmbedded)
                {
                    attached["mediaType"] = type;
                    attached["data"] = Convert.ToBase64String(File.ReadAllBytes(file));
                }
                files.Add(attached);
            }
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            fail(error.Message);
        }
        return files;
    }

    public static IEnumerable<string> Again(JsonElement command) =>
        Paths(command).Select(ProjectFiles.OnDrive).OfType<string>().Where(p => EmbeddedType(p) != null && File.Exists(p)).Take(20);

    public static IEnumerable<string> Paths(JsonElement command) => JsonFields.Texts(command, "paths");

    private static string? EmbeddedType(string file)
    {
        switch (Path.GetExtension(file).ToLowerInvariant())
        {
            case ".png": return "image/png";
            case ".jpg":
            case ".jpeg": return "image/jpeg";
            case ".gif": return "image/gif";
            case ".webp": return "image/webp";
            case ".pdf": return "application/pdf";
            default: return null;
        }
    }
}
