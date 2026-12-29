using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;

namespace ClaudeCode.Core;

internal sealed class ConsultSlips
{
    private readonly object gate = new object();
    private readonly Dictionary<string, Slip> open = new Dictionary<string, Slip>();

    public string Issue(ConsultChoice choice, string message)
    {
        var bytes = new byte[12];
        using (var random = RandomNumberGenerator.Create()) random.GetBytes(bytes);
        var id = BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
        lock (gate) open[id] = new Slip(choice, message);
        return id;
    }

    public ConsultChoice? Take(string? id)
    {
        lock (gate)
        {
            if (id == null || !open.TryGetValue(id, out var slip)) return null;
            open.Remove(id);
            return slip.Choice;
        }
    }

    public void Heard(string line)
    {
        lock (gate)
            foreach (var slip in open.Values.Where(s => !s.WasRead && line.Contains(s.Message))) slip.WasRead = true;
    }

    public IReadOnlyList<ConsultChoice> Unused()
    {
        lock (gate)
        {
            var left = open.Where(s => s.Value.WasRead).ToList();
            foreach (var slip in left) open.Remove(slip.Key);
            return left.Select(s => s.Value.Choice).ToList();
        }
    }

    public void Clear()
    {
        lock (gate) open.Clear();
    }

    private sealed class Slip
    {
        public Slip(ConsultChoice choice, string message)
        {
            Choice = choice;
            Message = message;
        }

        public ConsultChoice Choice { get; }
        public string Message { get; }
        public bool WasRead { get; set; }
    }
}
