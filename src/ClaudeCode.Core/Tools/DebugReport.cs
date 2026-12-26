using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;

namespace ClaudeCode.Core;

public enum DebugMode
{
    Off,
    Running,
    Stopped,
}

public sealed class DebugThread
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
}

public sealed class DebugFrame
{
    public string Function { get; set; } = "";
    public string File { get; set; } = "";
    public int Line { get; set; }
}

public sealed class DebugStop
{
    public string Reason { get; set; } = "";
    public string Exception { get; set; } = "";
    public int StoppedThread { get; set; }
    public int ShownThread { get; set; }
    public IReadOnlyList<DebugThread> Threads { get; set; } = Array.Empty<DebugThread>();
    public IReadOnlyList<DebugFrame> Frames { get; set; } = Array.Empty<DebugFrame>();
}

public static class DebugReport
{
    public const string Properties = """
        {
          "thread": {
            "type": "integer",
            "description": "Read the call stack of this thread, by its number in the list. Without it: the thread that stopped"
          }
        }
        """;
    public const int MaxFrames = 50;
    private const int MaxAsked = 20;
    private const int MaxThreads = 30;
    private const int MaxName = 200;

    public static ToolResult Create(DebugMode mode, DebugStop? stop, string? folder)
    {
        if (mode == DebugMode.Off)
            return new ToolResult("Visual Studio is not debugging.");
        if (mode == DebugMode.Running || stop == null)
            return new ToolResult(
                "The program is running in the debugger of Visual Studio, so there is no call stack to read. "
                    + "It has to stop first, for example at a breakpoint or an exception."
            );
        var reason = stop.Exception.Length > 0 ? $"by an exception of type {Short(stop.Exception)}" : stop.Reason;
        var threads = stop
            .Threads.Take(MaxThreads)
            .Select(t => $"{t.Id}{(t.Name.Length > 0 ? " " + Short(t.Name) : "")}{(t.Id == stop.StoppedThread ? " (stopped here)" : "")}");
        var more = stop.Threads.Count > MaxThreads ? $" and {stop.Threads.Count - MaxThreads} more" : "";
        var head =
            $"The program is stopped {reason}. Values and the exception message are not part of this.\n"
            + $"Threads: {string.Join(", ", threads)}{more}\n"
            + $"Call stack of thread {stop.ShownThread}, newest first:";
        var frames = stop
            .Frames.Take(MaxFrames)
            .Select((f, i) => $"#{i} {Short(f.Function)}{(f.File.Length > 0 ? $" at {ErrorReport.Shown(f.File, folder)}({f.Line})" : "")}")
            .ToList();
        if (stop.Frames.Count > MaxFrames)
            frames.Add("Older frames were left out.");
        return new ToolResult(head, frames);
    }

    public static JsonObject Asked(string exception, IReadOnlyList<DebugFrame> frames, System.Func<string, bool> exists)
    {
        var place = frames.FirstOrDefault(f => f.Line > 0 && ProjectFiles.OnDrive(f.File) is { } path && exists(path));
        return new JsonObject
        {
            ["kind"] = "crash",
            ["exception"] = Short(exception),
            ["file"] =
                place == null
                    ? null
                    : new JsonObject
                    {
                        ["name"] = Path.GetFileName(place.File),
                        ["path"] = ProjectFiles.OnDrive(place.File),
                        ["from"] = place.Line,
                        ["to"] = place.Line,
                    },
            ["stack"] = new JsonArray(
                frames
                    .Take(MaxAsked)
                    .Select(f => (JsonNode?)(Short(f.Function) + (f.File.Length > 0 ? $" in {Path.GetFileName(f.File)}:{f.Line}" : "")))
                    .ToArray()
            ),
            ["more"] = frames.Count > MaxAsked,
        };
    }

    public static int? Thread(JsonObject input) => Number(input, "thread");

    internal static int? Number(JsonObject input, string name) =>
        !(input[name] is { } value) ? (int?)null
        : value is JsonValue single && single.TryGetValue<int>(out var number) ? number
        : throw new System.ArgumentException($"{name} must be a whole number.");

    private static string Short(string text)
    {
        var line = string.Join(" ", text.Split((char[]?)null, System.StringSplitOptions.RemoveEmptyEntries));
        return line.Length > MaxName ? line.Substring(0, MaxName) + "…" : line;
    }
}
