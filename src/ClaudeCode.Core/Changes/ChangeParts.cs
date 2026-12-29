using System;
using System.Collections.Generic;
using System.Linq;

namespace ClaudeCode.Core;

public sealed class ChangePart
{
    internal ChangePart(Span span, int at, bool undone, int oldStart, int newStart, IReadOnlyList<string> lines, int more)
    {
        Span = span;
        At = at;
        Undone = undone;
        OldStart = oldStart;
        NewStart = newStart;
        Lines = lines;
        More = more;
    }

    public bool Undone { get; }
    public int OldStart { get; }
    public int NewStart { get; }
    public IReadOnlyList<string> Lines { get; }
    public int More { get; }
    internal Span Span { get; }
    internal int At { get; }
}

internal static class ChangeParts
{
    private const int Around = 3;
    private const int MostLines = 400;
    private const int LongestLine = 1000;

    public static IReadOnlyList<ChangePart> Created(string text)
    {
        var lines = text.Split('\n');
        var count = lines[lines.Length - 1].Length == 0 ? lines.Length - 1 : lines.Length;
        var span = new Span(0, 0, 0, count);
        return new[] { Part(span, 0, false, Array.Empty<string>(), lines, 0) };
    }

    public static IReadOnlyList<ChangePart>? Find(string before, string left, string now)
    {
        string[] old = before.Split('\n'), fresh = left.Split('\n'), current = now.Split('\n');
        var spans = LineDiff.Between(old, fresh);
        var places = new Search(old, fresh, current, spans).Places();
        return places == null ? null : spans.Select((span, i) => Part(span, places[i].At, places[i].Undone, old, fresh, Around)).ToList();
    }

    public static IReadOnlyList<ChangePart> List(string before, string left)
    {
        string[] old = before.Split('\n'), fresh = left.Split('\n');
        return LineDiff.Between(old, fresh).Select(span => Part(span, span.NewStart, false, old, fresh, Around)).ToList();
    }

    public static ChangePart Read(int oldStart, int newStart, List<string> lines) =>
        new ChangePart(default, 0, false, oldStart, newStart, lines.Take(MostLines).Select(Short).ToList(), Math.Max(0, lines.Count - MostLines));

    public static string Without(ChangePart part, string original, string current)
    {
        List<Line> old = Raw(original), now = Raw(current);
        var ending = current.Contains("\r\n") ? "\r\n" : "\n";
        var lines = now.Take(part.At)
            .Concat(old.Skip(part.Span.OldStart).Take(part.Span.OldEnd - part.Span.OldStart))
            .Concat(now.Skip(part.At + part.Span.NewEnd - part.Span.NewStart))
            .ToList();
        return string.Concat(lines.Select((line, i) => i == lines.Count - 1 ? line.Text : line.Text + (line.Ending ?? ending)));
    }

    private static ChangePart Part(Span span, int at, bool undone, string[] old, string[] fresh, int around)
    {
        var first = Math.Max(0, span.OldStart - around);
        var removed = Signed('-', old, span.OldStart, span.OldEnd);
        var added = Signed('+', fresh, span.NewStart, span.NewEnd);
        var shown = removed.Concat(added).Take(MostLines).ToList();
        var more = span.OldEnd - span.OldStart + span.NewEnd - span.NewStart - shown.Count;
        var lines = Signed(' ', old, first, span.OldStart)
            .Concat(shown)
            .Concat(more > 0 ? Enumerable.Empty<string>() : Signed(' ', old, span.OldEnd, Math.Min(old.Length, span.OldEnd + around)))
            .ToList();
        return new ChangePart(span, at, undone, first + 1, at - (span.OldStart - first) + 1, lines, more);
    }

    private static IEnumerable<string> Signed(char sign, string[] lines, int from, int to) =>
        lines.Skip(from).Take(to - from).Select(line => sign + Short(line));

    private static string Short(string line) => line.Length > LongestLine ? line.Substring(0, LongestLine) + "…" : line;

    private static List<Line> Raw(string text)
    {
        var lines = text.Split('\n');
        return lines.Select((line, i) =>
        {
            if (i == lines.Length - 1) return new Line(line, null);
            return line.EndsWith("\r", StringComparison.Ordinal) ? new Line(line.Substring(0, line.Length - 1), "\r\n") : new Line(line, "\n");
        }).ToList();
    }

    private readonly struct Line
    {
        public Line(string text, string? ending)
        {
            Text = text;
            Ending = ending;
        }

        public string Text { get; }
        public string? Ending { get; }
    }

    private sealed class Search
    {
        private readonly string[] old;
        private readonly string[] fresh;
        private readonly string[] current;
        private readonly List<Span> spans;

        public Search(string[] old, string[] fresh, string[] current, List<Span> spans)
        {
            this.old = old;
            this.fresh = fresh;
            this.current = current;
            this.spans = spans;
        }

        public (int At, bool Undone)[]? Places()
        {
            var tried = new HashSet<(int, int)>();
            var open = new Stack<(int Part, int At, Step? Before)>();
            open.Push((0, 0, null));
            while (open.Count > 0)
            {
                var (part, at, before) = open.Pop();
                if (!tried.Add((part, at))) continue;
                var from = part == 0 ? 0 : spans[part - 1].OldEnd;
                var to = part == spans.Count ? old.Length : spans[part].OldStart;
                if (!Matches(old, from, to, at)) continue;
                at += to - from;
                if (part == spans.Count)
                {
                    if (at == current.Length) return Listed(before);
                    continue;
                }
                var span = spans[part];
                if (Matches(old, span.OldStart, span.OldEnd, at)) open.Push((part + 1, at + span.OldEnd - span.OldStart, new Step(at, true, before)));
                if (Matches(fresh, span.NewStart, span.NewEnd, at)) open.Push((part + 1, at + span.NewEnd - span.NewStart, new Step(at, false, before)));
            }
            return null;
        }

        private bool Matches(string[] lines, int from, int to, int at)
        {
            if (at + to - from > current.Length) return false;
            for (var i = from; i < to; i++) if (lines[i] != current[at + i - from]) return false;
            return true;
        }

        private static (int, bool)[] Listed(Step? last)
        {
            var places = new List<(int, bool)>();
            for (var step = last; step != null; step = step.Before) places.Add((step.At, step.Undone));
            places.Reverse();
            return places.ToArray();
        }

        private sealed class Step
        {
            public Step(int at, bool undone, Step? before)
            {
                At = at;
                Undone = undone;
                Before = before;
            }

            public int At { get; }
            public bool Undone { get; }
            public Step? Before { get; }
        }
    }
}
