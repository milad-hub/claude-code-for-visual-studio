using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Debugger.Interop;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio
{
    internal sealed class DebuggerWatch : IDebugEventCallback2
    {
        private const uint Stopping = 2;
        private const enum_FRAMEINFO_FLAGS FrameFlags = enum_FRAMEINFO_FLAGS.FIF_FRAME | enum_FRAMEINFO_FLAGS.FIF_FUNCNAME | enum_FRAMEINFO_FLAGS.FIF_FUNCNAME_ARGS | enum_FRAMEINFO_FLAGS.FIF_FUNCNAME_ARGS_TYPES | enum_FRAMEINFO_FLAGS.FIF_FILTER_NON_USER_CODE;
        private static readonly Guid ExceptionEvent = typeof(IDebugExceptionEvent2).GUID;
        private static readonly Dictionary<Guid, string> Reasons = new Dictionary<Guid, string>
        {
            [typeof(IDebugBreakpointEvent2).GUID] = "at a breakpoint",
            [typeof(IDebugStepCompleteEvent2).GUID] = "after a step",
            [typeof(IDebugBreakEvent2).GUID] = "because it was paused",
            [typeof(IDebugEntryPointEvent2).GUID] = "at its start",
        };
        private static DebuggerWatch? watch;
        private IDebugProgram2? program;
        private IDebugThread2? thread;
        private string reason = "";
        private string exception = "";

        public static void Start()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            if (watch != null || !(Package.GetGlobalService(typeof(SVsShellDebugger)) is IVsDebugger debugger)) return;
            var started = new DebuggerWatch();
            if (ErrorHandler.Succeeded(debugger.AdviseDebugEventCallback(started))) watch = started;
        }

        public static async Task<ToolResult> StateAsync(Action check, int? wanted, string? folder, CancellationToken cancel)
        {
            await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
            check();
            var mode = Mode();
            return DebugReport.Create(mode, mode == DebugMode.Stopped ? Known().Read(wanted) : null, folder);
        }

        public int Event(IDebugEngine2 engine, IDebugProcess2 process, IDebugProgram2 from, IDebugThread2 at, IDebugEvent2 what, ref Guid kind, uint attributes)
        {
            if (kind == typeof(IDebugSessionDestroyEvent2).GUID)
            {
                program = null;
                thread = null;
            }
            else if ((attributes & Stopping) != 0 && from != null && at != null)
            {
                program = from;
                thread = at;
                reason = Reasons.TryGetValue(kind, out var known) ? known : "in the debugger";
                exception = kind == ExceptionEvent ? ExceptionType(what) : "";
            }
            return VSConstants.S_OK;
        }

        private static string ExceptionType(IDebugEvent2 what)
        {
            var info = new EXCEPTION_INFO[1];
            return what is IDebugExceptionEvent2 thrown && ErrorHandler.Succeeded(thrown.GetException(info)) ? info[0].bstrExceptionName ?? "" : "";
        }

        private static DebugMode Mode()
        {
            ThreadHelper.ThrowIfNotOnUIThread();
            var mode = new DBGMODE[1];
            if (!(Package.GetGlobalService(typeof(SVsShellDebugger)) is IVsDebugger debugger) || ErrorHandler.Failed(debugger.GetMode(mode))) return DebugMode.Off;
            var found = mode[0] & ~DBGMODE.DBGMODE_EncMask;
            return found == DBGMODE.DBGMODE_Break ? DebugMode.Stopped : found == DBGMODE.DBGMODE_Run ? DebugMode.Running : DebugMode.Off;
        }

        private static DebuggerWatch Known() =>
            watch?.thread != null ? watch : throw new InvalidOperationException("The program stopped before this chat was open, so the chat does not know where. Let the user step or continue once, then try again.");

        private DebugStop Read(int? wanted)
        {
            var shown = Chosen(wanted, out var threads, out var id);
            var frames = new List<DebugFrame>();
            foreach (var frame in Frames(shown)) frames.Add(Shown(frame));
            return new DebugStop { Reason = reason, Exception = exception, StoppedThread = Id(thread!), ShownThread = id, Threads = threads, Frames = frames };
        }

        private IDebugThread2 Chosen(int? wanted, out List<DebugThread> threads, out int id)
        {
            threads = new List<DebugThread>();
            id = wanted ?? Id(thread!);
            var chosen = wanted == null ? thread : null;
            ErrorHandler.ThrowOnFailure(program!.EnumThreads(out var all));
            var one = new IDebugThread2[1];
            uint got = 0;
            while (all.Next(1, one, ref got) == VSConstants.S_OK && got == 1)
            {
                var number = Id(one[0]);
                if (number == wanted) chosen = one[0];
                threads.Add(new DebugThread { Id = number, Name = Name(one[0]) });
            }
            return chosen ?? throw new ArgumentException($"There is no thread {wanted}.");
        }

        private static IEnumerable<FRAMEINFO> Frames(IDebugThread2 from)
        {
            ErrorHandler.ThrowOnFailure(from.EnumFrameInfo(FrameFlags, 10, out var all));
            var one = new FRAMEINFO[1];
            uint got = 0;
            for (var i = 0; i <= DebugReport.MaxFrames && all.Next(1, one, ref got) == VSConstants.S_OK && got == 1; i++) yield return one[0];
        }

        private static DebugFrame Shown(FRAMEINFO info)
        {
            var frame = new DebugFrame { Function = info.m_bstrFuncName ?? "" };
            if (info.m_pFrame != null && info.m_pFrame.GetDocumentContext(out var place) == VSConstants.S_OK && place != null)
            {
                if (place.GetName(enum_GETNAME_TYPE.GN_FILENAME, out var file) == VSConstants.S_OK) frame.File = file ?? "";
                var from = new TEXT_POSITION[1];
                if (place.GetStatementRange(from, new TEXT_POSITION[1]) == VSConstants.S_OK) frame.Line = (int)from[0].dwLine + 1;
            }
            return frame;
        }

        private static int Id(IDebugThread2 thread) => thread.GetThreadId(out var id) == VSConstants.S_OK ? (int)id : 0;

        private static string Name(IDebugThread2 thread)
        {
            var found = new THREADPROPERTIES100[1];
            var name = thread is IDebugThread100 named && named.GetThreadProperties100((uint)enum_THREADPROPERTY_FIELDS100.TPF100_DISPLAY_NAME, found) == VSConstants.S_OK ? found[0].bstrDisplayName ?? "" : "";
            return name.StartsWith("<", StringComparison.Ordinal) ? "" : name;
        }
    }
}
