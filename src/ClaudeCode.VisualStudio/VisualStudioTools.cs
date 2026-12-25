using System;
using System.Collections.Generic;
using Microsoft.VisualStudio.Shell;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio
{
    internal static class VisualStudioTools
    {
        public static IReadOnlyList<Tool> For(Func<string?> folder, Func<string?> solution, Func<string, bool> trusted, Func<bool> readsDebugger)
        {
            string? Trusted()
            {
                var open = solution();
                if (open != null && !trusted(open)) throw new InvalidOperationException("Visual Studio now has a solution open in a folder the user has not trusted, so nothing was read or built. The user can start a new chat there and trust the folder.");
                return open;
            }

            void Own()
            {
                if (Trusted() is { } open && folder() is { } chat && !BuildReport.Belongs(open, chat))
                    throw new InvalidOperationException("Visual Studio now has a solution of another folder open, so it was not built. The user can start a new chat for it.");
            }

            return new[]
            {
                new Tool("get_errors", "Reads the Error List of the Visual Studio window this chat is in: errors and warnings from the last build and from open files, with file and line. Use it when the user asks about errors, warnings or a failed build in Visual Studio.", async (input, cancel) =>
                {
                    string? open = null;
                    var rows = await ErrorList.ReadAsync(() => open = Trusted(), cancel);
                    return ErrorReport.Create(rows, input, folder(), open != null, KnownUIContexts.SolutionBuildingContext.IsActive);
                })
                {
                    Properties = ErrorReport.Properties,
                    ReadOnly = true,
                    WithoutAsking = true,
                },
                new Tool("build", "Builds the open solution, or one project of it, in the Visual Studio window this chat is in, and returns how it ended with the errors. Prefer it over dotnet build or msbuild. Warnings are only counted; get_errors reads them.", async (input, cancel) =>
                {
                    var project = input["project"]?.ToString();
                    var outcome = await Builder.RunAsync(Own, string.IsNullOrWhiteSpace(project) ? null : project, input["rebuild"]?.ToString() == "true", cancel);
                    return BuildReport.Create(outcome, await ErrorList.ReadSettledAsync(Own, cancel), folder());
                })
                {
                    Properties = BuildReport.Properties,
                },
                new Tool("get_debug_state", "Reads where the debugger of this Visual Studio window stopped: the reason, the type of the exception, the threads and the call stack with file and line. It has no values. Use it when the user asks why the program stopped or crashed while debugging.", (input, cancel) =>
                    DebuggerWatch.StateAsync(() => Trusted(), DebugReport.Thread(input), folder(), cancel))
                {
                    Properties = DebugReport.Properties,
                    ReadOnly = true,
                    WithoutAsking = true,
                    Offered = readsDebugger,
                },
            };
        }
    }
}
