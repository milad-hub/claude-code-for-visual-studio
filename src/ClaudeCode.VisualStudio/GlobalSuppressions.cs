using System.Diagnostics.CodeAnalysis;

[assembly: SuppressMessage("Maintainability", "CA1502", Scope = "member", Target = "~M:ClaudeCode.VisualStudio.ChatView.Act(System.Text.Json.JsonElement)", Justification = "One plain case per command.")]
[assembly: SuppressMessage("Usage", "VSTHRD001", Scope = "member", Target = "~P:ClaudeCode.VisualStudio.ExceptionLink.DisplayName", Justification = "The button is dressed after Visual Studio has drawn it.")]
[assembly: SuppressMessage("Usage", "VSTHRD003", Scope = "member", Target = "~M:ClaudeCode.VisualStudio.Builder.RunAsync(System.Action,System.String,System.Boolean,System.Threading.CancellationToken)~System.Threading.Tasks.Task{ClaudeCode.Core.BuildOutcome}", Justification = "The task ends with an event of the build.")]
[assembly: SuppressMessage("Usage", "VSTHRD010", Scope = "member", Target = "~M:ClaudeCode.VisualStudio.ChatWindow.Dispose(System.Boolean)", Justification = "Visual Studio closes windows on the main thread, and the view checks it.")]
