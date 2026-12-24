using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace ClaudeCode.Core
{
    public sealed class ClaudeSettings
    {
        public static readonly IReadOnlyCollection<string> Behaviors = new[] { "allow", "ask", "deny" };
        public static readonly IReadOnlyCollection<string> SkillStates = new[] { "on", "name-only", "user-invocable-only", "off" };
        private static readonly Regex Rule = new Regex(@"\A[A-Za-z_][\w*\-]*(\(.+\))?\z", RegexOptions.CultureInvariant);
        private static readonly JsonSerializerOptions Indented = new JsonSerializerOptions { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
        private static readonly Regex HookEvent = new Regex(@"\A[A-Z][A-Za-z]{1,59}\z", RegexOptions.CultureInvariant);
        private static readonly IReadOnlyDictionary<string, string> HookFields = new Dictionary<string, string> { ["command"] = "command", ["http"] = "url", ["prompt"] = "prompt", ["agent"] = "prompt" };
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

        public void SetOutputStyle(string folder, string name) =>
            Edit(FileOf(folder, "localSettings"), root => root["outputStyle"] = name);

        public void SaveHook(string folder, string source, string hookEvent, string matcher, JsonObject hook, string? oldMatcher = null, JsonObject? oldHook = null)
        {
            CheckHook(hookEvent, matcher, hook);
            Edit(FileOf(folder, source), root =>
            {
                if (oldHook != null)
                {
                    var (_, hooks, index) = FindHook(root, hookEvent, oldMatcher ?? "", oldHook);
                    if ((oldMatcher ?? "") == matcher)
                    {
                        hooks[index] = hook.DeepClone();
                        return;
                    }
                    TakeHook(root, hookEvent, oldMatcher ?? "", oldHook);
                }
                var groups = Groups(root, hookEvent);
                var group = groups.OfType<JsonObject>().FirstOrDefault(g => MatcherOf(g) == matcher && g["hooks"] is JsonArray);
                if (group == null)
                {
                    group = new JsonObject();
                    if (matcher.Length > 0) group["matcher"] = matcher;
                    group["hooks"] = new JsonArray();
                    groups.Add((JsonNode)group);
                }
                ((JsonArray)group["hooks"]!).Add(hook.DeepClone());
            });
        }

        public void RemoveHook(string folder, string source, string hookEvent, string matcher, JsonObject hook) =>
            Edit(FileOf(folder, source), root => TakeHook(root, hookEvent, matcher, hook));

        private static void CheckHook(string hookEvent, string matcher, JsonObject hook)
        {
            if (!HookEvent.IsMatch(hookEvent)) throw new ArgumentException($"Unexpected value: {hookEvent}");
            if (matcher.Length > 500 || matcher.Any(char.IsControl)) throw new ArgumentException("The matcher must be one line of up to 500 characters.");
            var field = TextOf(hook["type"]) is { } type && HookFields.TryGetValue(type, out var name) ? name : throw new ArgumentException("Unexpected hook type.");
            if (string.IsNullOrWhiteSpace(TextOf(hook[field])) || hook.ToJsonString().Length > 50000) throw new ArgumentException("Write what the hook runs.");
            if (field == "url" && !(Uri.TryCreate(TextOf(hook[field]), UriKind.Absolute, out var url) && (url.Scheme == "http" || url.Scheme == "https"))) throw new ArgumentException("Write the full address, starting with https://.");
            if (hook["timeout"] != null && !(hook["timeout"] is JsonValue timeout && timeout.TryGetValue<double>(out var seconds) && seconds > 0 && seconds <= 86400)) throw new ArgumentException("The timeout is a number of seconds.");
        }

        private static JsonArray Groups(JsonObject root, string hookEvent)
        {
            var all = Section(root, "hooks");
            if (all[hookEvent] is JsonArray groups) return groups;
            if (all[hookEvent] != null) throw new IOException($"\"{hookEvent}\" in the settings file is not a list, so nothing was changed.");
            all[hookEvent] = groups = new JsonArray();
            return groups;
        }

        private static (JsonObject Group, JsonArray Hooks, int Index) FindHook(JsonObject root, string hookEvent, string matcher, JsonObject hook)
        {
            if ((root["hooks"] as JsonObject)?[hookEvent] is JsonArray groups)
                foreach (var group in groups.OfType<JsonObject>().Where(g => MatcherOf(g) == matcher))
                    if (group["hooks"] is JsonArray hooks)
                        for (var i = 0; i < hooks.Count; i++)
                            if (JsonNode.DeepEquals(hooks[i], hook)) return (group, hooks, i);
            throw new IOException("That hook is not in the settings file any more.");
        }

        private static void TakeHook(JsonObject root, string hookEvent, string matcher, JsonObject hook)
        {
            var (group, hooks, index) = FindHook(root, hookEvent, matcher, hook);
            hooks.RemoveAt(index);
            if (hooks.Count > 0) return;
            var all = (JsonObject)root["hooks"]!;
            var groups = (JsonArray)all[hookEvent]!;
            groups.Remove(group);
            if (groups.Count == 0) all.Remove(hookEvent);
        }

        private static string MatcherOf(JsonObject group) => TextOf(group["matcher"]) ?? "";

        private static string? TextOf(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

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
