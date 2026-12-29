using System;
using System.Collections.Generic;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.VisualStudio.Shell;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal static class VisualStudioTools
{
    public static IReadOnlyList<Tool> For(
        Func<string?> folder,
        Func<string?> solution,
        Func<string, bool> trusted,
        Func<bool> readsDebugger,
        Func<string, JsonObject, CancellationToken, Task<string?>> confirm
    )
    {
        string? Trusted()
        {
            var open = solution();
            if (open != null && !trusted(open))
                throw new InvalidOperationException(
                    "Visual Studio now has a solution open in a folder the user has not trusted, so nothing was read or built. "
                        + "The user can start a new chat there and trust the folder."
                );
            if (folder() is { } chat && Worktrees.NameOf(chat) != Worktrees.NameOf(open))
                throw new InvalidOperationException(
                    "This chat works in its own git worktree, but Visual Studio shows another copy of the code, so its errors, builds and debugger "
                        + "say nothing about this chat's files. Use commands here instead, such as dotnet build."
                );
            return open;
        }

        void Debugged()
        {
            Trusted();
            if (!readsDebugger()) throw new InvalidOperationException("The user switched reading the debugger off.");
        }

        void Own()
        {
            if (Trusted() is { } open && folder() is { } chat && !BuildReport.Belongs(open, chat))
                throw new InvalidOperationException(
                    "Visual Studio now has a solution of another folder open, so it was not built. The user can start a new chat for it."
                );
        }

        return new[]
        {
            new Tool(
                "get_errors",
                "Reads the Error List of the Visual Studio window this chat is in: errors and warnings from the last build "
                    + "and from open files, with file and line. "
                    + "Use it when the user asks about errors, warnings or a failed build in Visual Studio.",
                async (input, cancel) =>
                {
                    string? open = null;
                    var rows = await ErrorList.ReadAsync(() => open = Trusted(), cancel);
                    await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
                    return ErrorReport.Create(rows, input, folder(), open != null, KnownUIContexts.SolutionBuildingContext.IsActive);
                }
            )
            {
                Properties = ErrorReport.Properties,
                ReadOnly = true,
                WithoutAsking = true,
            },
            new Tool(
                "build",
                "Builds the open solution, or one project of it, in the Visual Studio window this chat is in, "
                    + "and returns how it ended with the errors. Prefer it over dotnet build or msbuild. "
                    + "Warnings are only counted; get_errors reads them.",
                async (input, cancel) =>
                {
                    var project = input["project"]?.ToString();
                    var outcome = await Builder.RunAsync(
                        Own,
                        string.IsNullOrWhiteSpace(project) ? null : project,
                        input["rebuild"]?.ToString() == "true",
                        cancel
                    );
                    return BuildReport.Create(outcome, await ErrorList.ReadSettledAsync(Own, cancel), folder());
                }
            )
            {
                Properties = BuildReport.Properties,
            },
            new Tool(
                "get_debug_state",
                "Reads where the debugger of this Visual Studio window stopped: the reason, the type of the exception, the threads "
                    + "and the call stack with file and line. It has no values. "
                    + "Use it when the user asks why the program stopped or crashed while debugging.",
                (input, cancel) => DebuggerWatch.StateAsync(Debugged, DebugReport.Thread(input), folder(), cancel)
            )
            {
                Properties = DebugReport.Properties,
                ReadOnly = true,
                WithoutAsking = true,
                Offered = readsDebugger,
            },
            new Tool(
                DebugValues.Tool,
                "Reads the arguments, local variables and exception message of one frame while the debugger "
                    + "of this Visual Studio window is stopped. The user is asked every time, "
                    + "so call it only when the call stack of get_debug_state and the code do not explain the problem.",
                (input, cancel) =>
                    DebuggerWatch.ValuesAsync(
                        Debugged,
                        DebugReport.Thread(input),
                        DebugValues.Frame(input),
                        folder(),
                        (about, stop) => confirm(DebugValues.Tool, about, stop),
                        cancel
                    )
            )
            {
                Properties = DebugValues.Properties,
                ReadOnly = true,
                WithoutAsking = true,
                Offered = readsDebugger,
            },
        };
    }
}
