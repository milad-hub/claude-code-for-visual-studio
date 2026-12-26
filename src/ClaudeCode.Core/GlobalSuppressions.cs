using System.Diagnostics.CodeAnalysis;

[assembly: SuppressMessage("Maintainability", "CA1502", Scope = "member", Target = "~M:ClaudeCode.Core.ChatController.Talk(System.Text.Json.JsonElement)~System.Boolean", Justification = "One plain case per command.")]
[assembly: SuppressMessage("Maintainability", "CA1502", Scope = "member", Target = "~M:ClaudeCode.Core.ChatController.Configure(System.Text.Json.JsonElement)~System.Boolean", Justification = "One plain case per command.")]
[assembly: SuppressMessage("Reliability", "CA2213", Scope = "member", Target = "~F:ClaudeCode.Core.ClaudeProcess.outgoing", Justification = "The writing thread still reads it after Dispose.")]
