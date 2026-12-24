using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json.Nodes;

namespace ClaudeCode.Core
{
    public static class McpServers
    {
        public static bool IsNewName(string value) =>
            value.Length > 0 && value.Length <= 64 && value[0] != '-' && value.All(c => (c < 128 && char.IsLetterOrDigit(c)) || c == '-' || c == '_');

        public static bool IsLoginName(string value) =>
            value.Length > 0 && value.Length <= 200 && value[0] != '-' && value.All(c => char.IsLetterOrDigit(c) || " -_.:@/".IndexOf(c) >= 0);

        public static string AddArguments(string name, string scope) =>
            $"mcp add-json --scope {Scope(scope)} {Name(name)} -";

        public static string RemoveArguments(string name, string scope) =>
            $"mcp remove --scope {Scope(scope)} \"{(IsLoginName(name) ? name : throw new ArgumentException($"Unexpected value: {name}"))}\"";

        public static string Definition(string transport, string target, string extra)
        {
            var pairs = new JsonObject();
            foreach (var line in extra.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0))
            {
                var at = line.IndexOf(transport == "stdio" ? '=' : ':');
                if (at < 1) throw new ArgumentException(transport == "stdio" ? "Write each variable as NAME=value." : "Write each header as Name: value.");
                pairs[line.Substring(0, at).Trim()] = line.Substring(at + 1).Trim();
            }
            if (transport == "stdio")
            {
                var words = Words(target);
                if (words.Count == 0) throw new ArgumentException("Write the command that starts the server.");
                var server = new JsonObject { ["type"] = "stdio", ["command"] = words[0], ["args"] = new JsonArray(words.Skip(1).Select(w => (JsonNode?)w).ToArray()) };
                if (pairs.Count > 0) server["env"] = pairs;
                return server.ToJsonString();
            }
            if (transport != "http" && transport != "sse") throw new ArgumentException($"Unexpected value: {transport}");
            if (!Uri.TryCreate(target.Trim(), UriKind.Absolute, out var url) || (url.Scheme != "https" && url.Scheme != "http")) throw new ArgumentException("Write the full address, starting with https://.");
            var remote = new JsonObject { ["type"] = transport, ["url"] = target.Trim() };
            if (pairs.Count > 0) remote["headers"] = pairs;
            return remote.ToJsonString();
        }

        public static IReadOnlyList<string> Words(string line)
        {
            var words = new List<string>();
            var word = new StringBuilder();
            var quoted = false;
            var started = false;
            foreach (var c in line)
            {
                if (c == '"')
                {
                    quoted = !quoted;
                    started = true;
                }
                else if (char.IsWhiteSpace(c) && !quoted)
                {
                    if (started) words.Add(word.ToString());
                    word.Clear();
                    started = false;
                }
                else
                {
                    word.Append(c);
                    started = true;
                }
            }
            if (quoted) throw new ArgumentException("A quote in the command is not closed.");
            if (started) words.Add(word.ToString());
            return words;
        }

        private static string Scope(string scope) =>
            ClaudeCommand.Scopes.Contains(scope) ? scope : throw new ArgumentException($"Unexpected value: {scope}");

        private static string Name(string name) =>
            IsNewName(name) ? name : throw new ArgumentException("A server name can have letters, numbers, - and _ only.");
    }
}
