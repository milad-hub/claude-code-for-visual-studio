using System;
using System.Collections.Generic;
using Microsoft.VisualStudio.Shell;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio
{
    internal static class VisualStudioTools
    {
        public static IReadOnlyList<Tool> For(Func<string?> folder, Func<string?> solution) => new[]
        {
            new Tool("get_errors", "Reads the Error List of the Visual Studio window this chat is in: errors and warnings from the last build and from open files, with file and line. Use it when the user asks about errors, warnings or a failed build in Visual Studio.", async (input, cancel) =>
            {
                var rows = await ErrorList.ReadAsync(cancel);
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
                return ErrorReport.Create(rows, input, folder(), solution() != null, KnownUIContexts.SolutionBuildingContext.IsActive);
            })
            {
                Properties = ErrorReport.Properties,
                ReadOnly = true,
                WithoutAsking = true,
            },
        };
    }
}
