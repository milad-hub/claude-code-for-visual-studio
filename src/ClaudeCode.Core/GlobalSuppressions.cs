using System.Diagnostics.CodeAnalysis;

[assembly: SuppressMessage("Maintainability", "CA1502", Scope = "member", Target = "~M:ClaudeCode.Core.ChatController.Talk(System.Text.Json.JsonElement)~System.Boolean", Justification = "One plain case per command.")]
[assembly: SuppressMessage("Maintainability", "CA1502", Scope = "member", Target = "~M:ClaudeCode.Core.ChatController.Configure(System.Text.Json.JsonElement)~System.Boolean", Justification = "One plain case per command.")]
[assembly: SuppressMessage("Maintainability", "CA1502", Scope = "member", Target = "~M:ClaudeCode.Core.ChatController.Control(ClaudeCode.Core.ToolServer,System.String)~System.String", Justification = "To be split.")]
[assembly: SuppressMessage("Maintainability", "CA1502", Scope = "member", Target = "~M:ClaudeCode.Core.DebugValues.Create(System.String,System.Collections.Generic.IEnumerable{ClaudeCode.Core.DebugValue},System.Func{System.Boolean})~ClaudeCode.Core.ToolResult", Justification = "To be split.")]
[assembly: SuppressMessage("Maintainability", "CA1502", Scope = "member", Target = "~M:ClaudeCode.Core.FileChanges.InTurn(System.String,System.String,System.Collections.Generic.List{System.ValueTuple{System.String,System.String,System.Text.Json.Nodes.JsonObject,System.DateTimeOffset}},System.Collections.Generic.IReadOnlyList{ClaudeCode.Core.Backup})~ClaudeCode.Core.TurnChange", Justification = "To be split.")]
[assembly: SuppressMessage("Reliability", "CA2213", Scope = "member", Target = "~F:ClaudeCode.Core.ClaudeProcess.outgoing", Justification = "The writing thread still reads it after Dispose.")]
