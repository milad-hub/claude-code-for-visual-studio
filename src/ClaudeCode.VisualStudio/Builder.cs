using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio
{
    internal sealed class Builder : IVsUpdateSolutionEvents2
    {
        private const uint Build = (uint)VSSOLNBUILDUPDATEFLAGS.SBF_OPERATION_BUILD;
        private const uint Rebuild = Build | (uint)VSSOLNBUILDUPDATEFLAGS.SBF_OPERATION_FORCE_UPDATE;
        private readonly TaskCompletionSource<BuildOutcome> done = new TaskCompletionSource<BuildOutcome>(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly Stopwatch clock = Stopwatch.StartNew();
        private int built;
        private int failed;

        public static async Task<BuildOutcome> RunAsync(Action check, string? project, bool rebuild, CancellationToken cancel)
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
            check();
            if (!KnownUIContexts.SolutionExistsAndFullyLoadedContext.IsActive || !(Package.GetGlobalService(typeof(SVsSolution)) is IVsSolution solution) || SolutionFile(solution) == null)
                throw new InvalidOperationException(KnownUIContexts.SolutionOpeningContext.IsActive ? "The solution is still loading. Try again in a moment." : "No solution is open in Visual Studio, so there is nothing to build. A folder without a solution can only be built with a command.");
            if (KnownUIContexts.DebuggingContext.IsActive) throw new InvalidOperationException("Visual Studio is debugging. Building has to wait until the user stops that.");
            var manager = (IVsSolutionBuildManager2)Package.GetGlobalService(typeof(SVsSolutionBuildManager));
            ErrorHandler.ThrowOnFailure(manager.QueryBuildManagerBusy(out var busy));
            if (busy != 0) throw new InvalidOperationException("A build is already running in Visual Studio. Wait for it, then read the errors with get_errors.");
            var chosen = project == null ? null : Project(solution, project);
            var builder = new Builder();
            ErrorHandler.ThrowOnFailure(manager.AdviseUpdateSolutionEvents(builder, out var cookie));
            try
            {
                var flags = rebuild ? Rebuild : Build;
                var started = chosen == null
                    ? manager.StartSimpleUpdateSolutionConfiguration(flags, 0, 0)
                    : manager.StartSimpleUpdateProjectConfiguration(chosen, null, null, flags, 0, 0);
                if (ErrorHandler.Failed(started)) throw new InvalidOperationException("Visual Studio did not start the build.");
                using (cancel.Register(() => builder.done.TrySetCanceled()))
                    return await builder.done.Task;
            }
            finally
            {
                await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync();
                manager.UnadviseUpdateSolutionEvents(cookie);
                if (builder.done.Task.IsCanceled) manager.CancelUpdateSolutionConfiguration();
            }
        }

        public static string? SolutionFile(IVsSolution solution)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            return ErrorHandler.Succeeded(solution.GetSolutionInfo(out _, out var file, out _)) && File.Exists(file) ? file : null;
        }

        private static IVsHierarchy Project(IVsSolution solution, string wanted)
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            var kind = Guid.Empty;
            ErrorHandler.ThrowOnFailure(solution.GetProjectEnum((uint)__VSENUMPROJFLAGS.EPF_LOADEDINSOLUTION, ref kind, out var all));
            var projects = new List<(string Name, IVsHierarchy Hierarchy)>();
            var next = new IVsHierarchy[1];
            while (all.Next(1, next, out var count) == VSConstants.S_OK && count == 1)
                if (ErrorHandler.Succeeded(solution.GetUniqueNameOfProject(next[0], out var name)) && name.EndsWith("proj", StringComparison.OrdinalIgnoreCase))
                    projects.Add((name, next[0]));
            return projects[BuildReport.Find(wanted, projects.Select(p => p.Name).ToList())].Hierarchy;
        }

        public int UpdateSolution_Done(int succeeded, int modified, int cancelled)
        {
            done.TrySetResult(new BuildOutcome { Succeeded = succeeded != 0, Cancelled = cancelled != 0, Built = built, Failed = failed, Time = clock.Elapsed });
            return VSConstants.S_OK;
        }

        public int UpdateProjectCfg_Done(IVsHierarchy project, IVsCfg projectConfiguration, IVsCfg solutionConfiguration, uint action, int success, int cancelled)
        {
            if (success != 0) built++;
            else if (cancelled == 0) failed++;
            return VSConstants.S_OK;
        }

        public int UpdateSolution_Begin(ref int cancel) => VSConstants.S_OK;

        public int UpdateSolution_StartUpdate(ref int cancel) => VSConstants.S_OK;

        public int UpdateSolution_Cancel() => VSConstants.S_OK;

        public int OnActiveProjectCfgChange(IVsHierarchy project) => VSConstants.S_OK;

        public int UpdateProjectCfg_Begin(IVsHierarchy project, IVsCfg projectConfiguration, IVsCfg solutionConfiguration, uint action, ref int cancel) => VSConstants.S_OK;
    }
}
