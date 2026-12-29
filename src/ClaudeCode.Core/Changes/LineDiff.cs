using System;
using System.Collections.Generic;
using System.Linq;

namespace ClaudeCode.Core;

internal readonly struct Span
{
    public Span(int oldStart, int oldEnd, int newStart, int newEnd)
    {
        OldStart = oldStart;
        OldEnd = oldEnd;
        NewStart = newStart;
        NewEnd = newEnd;
    }

    public int OldStart { get; }
    public int OldEnd { get; }
    public int NewStart { get; }
    public int NewEnd { get; }
}

internal static class LineDiff
{
    private const int MostChanges = 1500;

    public static List<Span> Between(string[] old, string[] fresh)
    {
        var start = 0;
        while (start < old.Length && start < fresh.Length && old[start] == fresh[start]) start++;
        int oldEnd = old.Length, newEnd = fresh.Length;
        while (oldEnd > start && newEnd > start && old[oldEnd - 1] == fresh[newEnd - 1])
        {
            oldEnd--;
            newEnd--;
        }
        if (start == oldEnd && start == newEnd) return new List<Span>();
        var steps = Steps(old, fresh, start, oldEnd, newEnd);
        return steps == null ? new List<Span> { new Span(start, oldEnd, start, newEnd) } : Joined(steps, old);
    }

    private static List<Span>? Steps(string[] old, string[] fresh, int start, int oldEnd, int newEnd)
    {
        int rows = oldEnd - start, columns = newEnd - start, most = Math.Min(rows + columns, MostChanges), middle = most + 1;
        var reach = new int[2 * most + 3];
        var trail = new List<int[]>();
        for (var changes = 0; changes <= most; changes++)
        {
            for (var diagonal = -changes; diagonal <= changes; diagonal += 2)
            {
                var row = GoesDown(reach, middle, diagonal, changes) ? reach[middle + diagonal + 1] : reach[middle + diagonal - 1] + 1;
                while (row < rows && row - diagonal < columns && old[start + row] == fresh[start + row - diagonal]) row++;
                reach[middle + diagonal] = row;
                if (row >= rows && row - diagonal >= columns) return Back(trail, start, rows, columns);
            }
            trail.Add(reach.Skip(middle - changes - 1).Take(2 * changes + 3).ToArray());
        }
        return null;
    }

    private static bool GoesDown(int[] reach, int middle, int diagonal, int changes) =>
        diagonal == -changes || diagonal != changes && reach[middle + diagonal - 1] < reach[middle + diagonal + 1];

    private static List<Span> Back(List<int[]> trail, int start, int row, int column)
    {
        var steps = new List<Span>();
        for (var changes = trail.Count; changes > 0; changes--)
        {
            var reach = trail[changes - 1];
            var diagonal = row - column;
            var from = diagonal + (GoesDown(reach, changes, diagonal, changes) ? 1 : -1);
            int fromRow = reach[changes + from], fromColumn = fromRow - from;
            steps.Add(from > diagonal
                ? new Span(start + fromRow, start + fromRow, start + fromColumn, start + fromColumn + 1)
                : new Span(start + fromRow, start + fromRow + 1, start + fromColumn, start + fromColumn));
            row = fromRow;
            column = fromColumn;
        }
        steps.Reverse();
        return steps;
    }

    private static List<Span> Joined(List<Span> steps, string[] old)
    {
        var parts = new List<Span>();
        foreach (var step in steps)
        {
            var last = parts.Count == 0 ? (Span?)null : parts[parts.Count - 1];
            if (last is { } one && !old.Skip(one.OldEnd).Take(step.OldStart - one.OldEnd).Any(line => line.Any(char.IsLetterOrDigit)))
                parts[parts.Count - 1] = new Span(one.OldStart, step.OldEnd, one.NewStart, step.NewEnd);
            else parts.Add(step);
        }
        return parts;
    }
}
