using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.VisualStudio.Shell;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio
{
    internal static class VisualStudioTools
    {
        public static IReadOnlyList<Tool> For(Func<string?> folder, Func<string?> solution, Func<string, bool> trusted) => new[]
        {
            new Tool("get_errors", "Reads the Error List of the Visual Studio window this chat is in: errors and warnings from the last build and from open files, with file and line. Use it when the user asks about errors, warnings or a failed build in Visual Studio.", async (input, cancel) =>
            {
                await OpenSolutionAsync(solution, trusted, cancel);
                var rows = await ErrorList.ReadAsync(cancel);
                var open = await OpenSolutionAsync(solution, trusted, cancel);
                return ErrorReport.Create(rows, input, folder(), open != null, KnownUIContexts.SolutionBuildingContext.IsActive);
            })
            {
                Properties = ErrorReport.Properties,
                ReadOnly = true,
                WithoutAsking = true,
            },
        };

        private static async Task<string?> OpenSolutionAsync(Func<string?> solution, Func<string, bool> trusted, CancellationToken cancel)
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
            var open = solution();
            if (open != null && !trusted(open)) throw new InvalidOperationException("Visual Studio now has a solution open in a folder the user has not trusted, so its errors were not read. The user can start a new chat there and trust the folder.");
            return open;
        }
    }
}
