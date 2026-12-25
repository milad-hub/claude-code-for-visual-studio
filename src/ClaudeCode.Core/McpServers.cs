using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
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

        public static JsonArray Problems(string folder, string accountFile)
        {
            var found = new JsonArray();
            try
            {
                Check(Load(Path.Combine(folder, ".mcp.json"))?["mcpServers"], "project", found);
            }
            catch (JsonException error)
            {
                found.Add(Problem(null, "project", $"The file .mcp.json is not valid JSON (line {error.LineNumber + 1}), so none of its servers load."));
            }
            try
            {
                var account = Load(accountFile);
                Check(account?["mcpServers"], "user", found);
                foreach (var project in (account?["projects"] as JsonObject ?? new JsonObject()).Where(p => SamePath(p.Key, folder)))
                    Check((project.Value as JsonObject)?["mcpServers"], "local", found);
            }
            catch (JsonException)
            {
            }
            return found;
        }

        private static JsonObject? Load(string file) =>
            File.Exists(file) ? JsonNode.Parse(File.ReadAllText(file)) as JsonObject : null;

        private static bool SamePath(string a, string b) =>
            string.Equals(a.Replace('/', '\\').TrimEnd('\\'), b.Replace('/', '\\').TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);

        private static void Check(JsonNode? servers, string scope, JsonArray found)
        {
            foreach (var server in servers as JsonObject ?? new JsonObject())
                if (Mistake(server.Value) is { } text) found.Add(Problem(server.Key, scope, text));
        }

        private static JsonNode Problem(string? name, string scope, string text) =>
            new JsonObject { ["name"] = name, ["scope"] = scope, ["text"] = text };

        private static string? Mistake(JsonNode? definition)
        {
            if (!(definition is JsonObject server)) return "It is not written as an object.";
            var type = server["type"]?.ToString();
            bool command = server["command"] != null, url = server["url"] != null;
            if (type == null) return command ? null : url ? "It has an address but no \"type\". Add \"type\": \"http\"." : "It has no \"command\" and no \"url\".";
            if (type == "stdio") return command ? null : "It has no \"command\".";
            if (type == "http" || type == "sse" || type == "ws") return url ? null : "It has no \"url\".";
            return $"The type \"{type}\" is unknown. Use stdio, http, sse or ws.";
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
