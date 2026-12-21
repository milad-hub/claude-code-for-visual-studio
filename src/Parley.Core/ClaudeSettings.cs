using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Parley.Core
{
    public sealed class ClaudeSettings
    {
        public static readonly IReadOnlyCollection<string> Behaviors = new[] { "allow", "ask", "deny" };
        public static readonly IReadOnlyCollection<string> SkillStates = new[] { "on", "name-only", "user-invocable-only", "off" };
        private static readonly Regex Rule = new Regex(@"\A[A-Za-z_][\w*\-]*(\(.+\))?\z", RegexOptions.CultureInvariant);
        private static readonly JsonSerializerOptions Indented = new JsonSerializerOptions { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
        private static readonly object Gate = new object();
        private static readonly Encoding Strict = new UTF8Encoding(false, true);
        private readonly string configFolder;

        public ClaudeSettings(string? configFolder = null) => this.configFolder = configFolder ?? SessionStore.DefaultConfigFolder();

        public void AddRule(string folder, string source, string behavior, string rule)
        {
            CheckBehavior(behavior);
            if (rule.Length > 2000 || rule.Any(char.IsControl) || !Rule.IsMatch(rule)) throw new ArgumentException("Write a rule as Tool or Tool(pattern), for example Bash(npm test *).");
            Edit(FileOf(folder, source), root =>
            {
                var rules = Rules(root, behavior, true)!;
                if (!rules.Any(r => Same(r, rule))) rules.Add(rule);
            });
        }

        public void RemoveRule(string folder, string source, string behavior, string rule)
        {
            CheckBehavior(behavior);
            Edit(FileOf(folder, source), root =>
            {
                var rules = Rules(root, behavior, false);
                var found = rules?.Where(r => Same(r, rule)).ToList();
                if (found == null || found.Count == 0) throw new IOException("That rule is not in the settings file any more.");
                foreach (var node in found) rules!.Remove(node);
            });
        }

        private static void CheckBehavior(string behavior)
        {
            if (!Behaviors.Contains(behavior)) throw new ArgumentException($"Unexpected value: {behavior}");
        }

        public void SetSkill(string folder, string name, string state)
        {
            if (name.Length == 0 || name.Length > 200 || name.Any(char.IsControl) || !SkillStates.Contains(state)) throw new ArgumentException($"Unexpected value: {state}");
            Edit(FileOf(folder, "localSettings"), root => Section(root, "skillOverrides")[name] = state);
        }

        public void SetAutoMemory(bool on) =>
            Edit(Path.Combine(configFolder, "settings.json"), root => root["autoMemoryEnabled"] = on);

        private string FileOf(string folder, string source)
        {
            switch (source)
            {
                case "userSettings": return Path.Combine(configFolder, "settings.json");
                case "projectSettings": return Path.Combine(folder, ".claude", "settings.json");
                case "localSettings": return Path.Combine(folder, ".claude", "settings.local.json");
                default: throw new ArgumentException($"Unexpected value: {source}");
            }
        }

        private static JsonArray? Rules(JsonObject root, string behavior, bool create)
        {
            if (!create && !(root["permissions"] is JsonObject)) return null;
            var permissions = Section(root, "permissions");
            if (permissions[behavior] is JsonArray rules) return rules;
            if (permissions[behavior] != null) throw new IOException($"\"{behavior}\" in the settings file is not a list, so nothing was changed.");
            if (!create) return null;
            permissions[behavior] = rules = new JsonArray();
            return rules;
        }

        private static JsonObject Section(JsonObject root, string name)
        {
            if (root[name] is JsonObject section) return section;
            if (root[name] != null) throw new IOException($"\"{name}\" in the settings file has an unexpected form, so nothing was changed.");
            root[name] = section = new JsonObject();
            return section;
        }

        private static bool Same(JsonNode? node, string text) => node is JsonValue value && value.TryGetValue<string>(out var found) && found == text;

        private static void Edit(string file, Action<JsonObject> change)
        {
            lock (Gate)
            {
                string? before = null;
                string after;
                try
                {
                    if (File.Exists(file)) before = File.ReadAllText(file, Strict);
                    var root = string.IsNullOrWhiteSpace(before) ? new JsonObject() : JsonNode.Parse(before!) as JsonObject ?? throw new IOException($"{file} is not a settings file, so nothing was changed.");
                    change(root);
                    after = root.ToJsonString(Indented).Replace("\r\n", "\n") + (before == null || before.EndsWith("\n", StringComparison.Ordinal) ? "\n" : "");
                }
                catch (Exception error) when (error is JsonException || error is ArgumentException)
                {
                    throw new IOException($"{file} could not be read as settings, so nothing was changed. {error.Message}");
                }
                if (before != null && before.Contains("\r\n")) after = after.Replace("\n", "\r\n");
                if (after != before) Write(file, before, after);
            }
        }

        private static void Write(string file, string? before, string after)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
            if (before != null && (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0) throw new IOException($"{file} is a link, so nothing was changed. Edit the file it points to.");
            var draft = $"{file}.{Guid.NewGuid():N}.tmp";
            try
            {
                File.WriteAllText(draft, after, Strict);
                if (before == null) File.Move(draft, file);
                else if (File.ReadAllText(file, Strict) != before) throw new IOException("The settings file changed at the same moment. Try again.");
                else File.Replace(draft, file, null);
            }
            finally
            {
                if (File.Exists(draft)) File.Delete(draft);
            }
        }
    }
}
