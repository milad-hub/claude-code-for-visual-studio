using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Tasks;
using static ClaudeCode.Core.JsonFields;

namespace ClaudeCode.Core;

internal sealed class SettingsCommands
{
    private readonly Func<string?> folder;
    private readonly Action<string> post;
    private readonly ClaudeSettings settings;
    private readonly BackgroundWork background;
    private readonly Func<string> executable;
    private readonly Func<Action<string, Func<string, string>>> askLater;
    private readonly PluginCatalog catalog;
    private readonly OwnActions actions;
    private Task saves = Task.CompletedTask;

    public SettingsCommands(
        Func<string?> folder,
        Action<string> post,
        ClaudeSettings settings,
        BackgroundWork background,
        Func<string> executable,
        Func<Action<string, Func<string, string>>> askLater,
        OwnActions actions
    )
    {
        this.folder = folder;
        this.post = post;
        this.settings = settings;
        this.background = background;
        this.executable = executable;
        this.askLater = askLater;
        this.actions = actions;
        catalog = new PluginCatalog(executable);
    }

    public bool Handle(JsonElement command) => HandlePlugins(command) || HandleServers(command) || HandleActions(command) || HandleFiles(command);

    private bool HandlePlugins(JsonElement command)
    {
        switch (Text(command, "kind"))
        {
            case "plugins":
                background.Run(catalog.List);
                return true;
            case "pluginChange":
                string action = Text(command, "action") ?? "", plugin = Text(command, "name") ?? "", at = Text(command, "scope") ?? "";
                ChangePlugins(command, open => catalog.Change(open, action, plugin, at));
                return true;
            case "setPluginOptions":
                var configured = Text(command, "name") ?? "";
                var values = (Object(command, "values") ?? new JsonObject()).ToJsonString();
                ChangePlugins(command, open => catalog.SetOptions(open, configured, values));
                return true;
            case "pluginOptions":
                var asked = Text(command, "name") ?? "";
                background.Run(open => catalog.Options(open, asked));
                return true;
            case "pluginSearch":
                var wanted = Text(command, "query") ?? "";
                background.Run(open => catalog.Search(open, wanted));
                return true;
            default:
                return false;
        }
    }

    private bool HandleServers(JsonElement command)
    {
        switch (Text(command, "kind"))
        {
            case "addMcp":
                string added = Text(command, "name") ?? "",
                    scope = Text(command, "scope") ?? "",
                    transport = Text(command, "transport") ?? "",
                    target = Text(command, "target") ?? "",
                    extra = Text(command, "extra") ?? "";
                Task.Run(
                    Change(command, "mcp_status", open => Mcp(open, McpServers.AddArguments(added, scope), McpServers.Definition(transport, target, extra)))
                );
                return true;
            case "removeMcp":
                string removed = Text(command, "name") ?? "", from = Text(command, "scope") ?? "";
                Task.Run(Change(command, "mcp_status", open => Mcp(open, McpServers.RemoveArguments(removed, from), null)));
                return true;
            default:
                return false;
        }
    }

    private bool HandleActions(JsonElement command)
    {
        switch (Text(command, "kind"))
        {
            case "ownActions":
                background.Run(_ => new JsonObject
                {
                    ["kind"] = "ownActions",
                    ["items"] = ListOf(actions.Read().Select(action => new JsonObject { ["name"] = action.Name, ["prompt"] = action.Prompt })),
                }.ToJsonString());
                return true;
            case "saveOwnActions":
                var wanted = command.GetProperty("items").EnumerateArray()
                    .Select(item => new OwnAction { Name = Text(item, "name") ?? "", Prompt = Text(item, "prompt") ?? "" })
                    .ToArray();
                Save(command, "own_actions", _ => actions.Save(wanted));
                return true;
            default:
                return false;
        }
    }

    private bool HandleFiles(JsonElement command)
    {
        switch (Text(command, "kind"))
        {
            case "addRule":
            case "removeRule":
                var add = Text(command, "kind") == "addRule";
                string source = Text(command, "source") ?? "", behavior = Text(command, "behavior") ?? "", rule = Text(command, "rule") ?? "";
                Save(command, "list_permission_rules", open =>
                {
                    if (add) settings.AddRule(open, source, behavior, rule.Trim());
                    else settings.RemoveRule(open, source, behavior, rule);
                });
                return true;
            case "saveHook":
            case "removeHook":
                var saveHook = Text(command, "kind") == "saveHook";
                string place = Text(command, "source") ?? "", hookEvent = Text(command, "event") ?? "", matcher = Text(command, "matcher") ?? "";
                var oldMatcher = Text(command, "oldMatcher");
                JsonObject hook = Object(command, "hook") ?? new JsonObject(), oldHook = Object(command, "oldHook")!;
                Save(command, "get_hooks_listing", open =>
                {
                    if (saveHook) settings.SaveHook(open, place, hookEvent, matcher.Trim(), hook, oldMatcher, oldHook);
                    else settings.RemoveHook(open, place, hookEvent, matcher, hook);
                });
                return true;
            case "addStyle":
                string styleName = (Text(command, "name") ?? "").Trim(),
                    about = (Text(command, "description") ?? "").Trim(),
                    instructions = Text(command, "instructions") ?? "";
                bool shared = Flag(command, "project") == true,
                    keep = Flag(command, "keepCoding") == true;
                Save(command, "output_style", open =>
                {
                    OutputStyles.Create(
                        Path.Combine(shared ? Path.Combine(open, ".claude") : SessionStore.DefaultConfigFolder(), "output-styles"),
                        styleName,
                        about,
                        instructions,
                        keep
                    );
                    settings.SetOutputStyle(open, styleName);
                });
                return true;
            case "setSkill":
                string skill = Text(command, "name") ?? "", state = Text(command, "value") ?? "";
                Save(command, "get_skills_dialog", open => settings.SetSkill(open, skill, state));
                return true;
            case "setAutoMemory":
                var memory = Flag(command, "on") == true;
                Save(command, "get_memory_dialog", _ => settings.SetAutoMemory(memory));
                return true;
            case "setRemoteAlways":
                var always = Flag(command, "on") == true;
                Save(command, "remote_control", _ => settings.SetRemoteAlways(always));
                return true;
            default:
                return false;
        }
    }

    private void Save(JsonElement command, string panel, Action<string> change)
    {
        var job = Change(command, panel, change);
        saves = saves.ContinueWith(_ => job(), TaskScheduler.Default);
    }

    private Action Change(JsonElement command, string panel, Action<string> change)
    {
        var open = folder();
        var saved = new JsonObject
        {
            ["kind"] = "saved",
            ["request"] = command.TryGetProperty("request", out var number) && number.TryGetInt32(out var value) ? value : 0,
            ["change"] = Text(command, "kind"),
            ["panel"] = panel,
            ["name"] = Text(command, "name"),
        };
        return () =>
        {
            try
            {
                change(open ?? throw new IOException("Open a folder first."));
            }
            catch (Exception error) when (BackgroundWork.IsExpected(error))
            {
                saved["error"] = error.Message;
            }
            post(saved.ToJsonString());
        };
    }

    private void ChangePlugins(JsonElement command, Action<string> change)
    {
        var ask = askLater();
        Task.Run(Change(command, "plugins", open =>
        {
            change(open);
            ask("reload_plugins", id => ClaudeProtocol.Panel(id, "reload_plugins"));
        }));
    }

    private void Mcp(string open, string arguments, string? definition) =>
        ClaudeCommand.Run(executable(), arguments, open, 30000, definition);
}
