using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Debugger.Interop;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;
using ClaudeCode.Core;

namespace ClaudeCode.VisualStudio;

internal sealed class DebuggerWatch : IDebugEventCallback2
{
    private const uint Stopping = 2;
    private const uint CallTime = 1000;
    private const enum_DEBUGPROP_INFO_FLAGS ValueFlags =
        enum_DEBUGPROP_INFO_FLAGS.DEBUGPROP_INFO_FULLNAME
        | enum_DEBUGPROP_INFO_FLAGS.DEBUGPROP_INFO_NAME
        | enum_DEBUGPROP_INFO_FLAGS.DEBUGPROP_INFO_TYPE
        | enum_DEBUGPROP_INFO_FLAGS.DEBUGPROP_INFO_VALUE
        | enum_DEBUGPROP_INFO_FLAGS.DEBUGPROP_INFO_ATTRIB
        | enum_DEBUGPROP_INFO_FLAGS.DEBUGPROP_INFO_PROP
        | (enum_DEBUGPROP_INFO_FLAGS)(
            enum_DEBUGPROP_INFO_FLAGS100.DEBUGPROP100_INFO_NOFUNCEVAL
            | enum_DEBUGPROP_INFO_FLAGS100.DEBUGPROP100_INFO_NOSIDEEFFECTS
            | enum_DEBUGPROP_INFO_FLAGS100.DEBUGPROP100_INFO_VALUE_NO_TOSTRING
            | enum_DEBUGPROP_INFO_FLAGS100.DEBUGPROP100_INFO_VALUE_RAW
        );
    private static readonly Guid LocalsAndArguments = new Guid("e74721bb-10c0-40f5-807f-920d37f95419");
    private const enum_FRAMEINFO_FLAGS FrameFlags =
        enum_FRAMEINFO_FLAGS.FIF_FRAME
        | enum_FRAMEINFO_FLAGS.FIF_FUNCNAME
        | enum_FRAMEINFO_FLAGS.FIF_FUNCNAME_ARGS
        | enum_FRAMEINFO_FLAGS.FIF_FUNCNAME_ARGS_TYPES
        | enum_FRAMEINFO_FLAGS.FIF_FILTER_NON_USER_CODE;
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
    private int stops;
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

    public static async Task<ToolResult> ValuesAsync(
        Action check,
        int? wanted,
        int number,
        string? folder,
        Func<JsonObject, CancellationToken, Task<string?>> confirm,
        CancellationToken cancel
    )
    {
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
        check();
        if (Mode() != DebugMode.Stopped) throw new InvalidOperationException("The program is not stopped in the debugger, so there are no values to read.");
        var known = Known();
        var stop = known.stops;
        var frames = Frames(known.Chosen(wanted, out _, out _)).ToList();
        if (number >= frames.Count) throw new ArgumentException($"There is no frame {number}. The call stack has {frames.Count}.");
        var frame = Shown(frames[number]);
        var place = frame.File.Length > 0 ? $"{ErrorReport.Shown(frame.File, folder)}({frame.Line})" : "";
        var modules = Modules(known.program!);
        var refusal = await confirm(new JsonObject { ["function"] = frame.Function, ["place"] = place }, cancel);
        if (refusal != null) throw new InvalidOperationException(refusal);
        using var simple = await Task.Run(() => new SimpleProperties(modules), cancel);
        await ThreadHelper.JoinableTaskFactory.SwitchToMainThreadAsync(cancel);
        check();
        if (Mode() != DebugMode.Stopped || known.stops != stop)
            throw new InvalidOperationException("The program went on while the question was open, so nothing was read.");
        var time = Stopwatch.StartNew();
        return DebugValues.Create(
            $"Values of {frame.Function}{(place.Length > 0 ? " at " + place : "")}.",
            new Reader(frames[number].m_pFrame, simple).Values(),
            () => time.Elapsed > DebugValues.Limit
        );
    }

    public static JsonObject Crash(IDebugExceptionEvent2? what, IDebugStackFrame2? at)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var frames = new List<DebugFrame>();
        if (at != null && at.GetThread(out var from) == VSConstants.S_OK && from != null)
            foreach (var frame in Frames(from)) frames.Add(Shown(frame));
        return DebugReport.Asked(ExceptionType(what), frames, File.Exists);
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
            stops++;
            reason = Reasons.TryGetValue(kind, out var known) ? known : "in the debugger";
            exception = kind == ExceptionEvent ? ExceptionType(what) : "";
        }
        return VSConstants.S_OK;
    }

    private static string ExceptionType(object? what)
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
        watch?.thread != null
            ? watch
            : throw new InvalidOperationException(
                "The program stopped before this chat was open, so the chat does not know where. Let the user step or continue once, then try again."
            );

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

    private static List<string> Modules(IDebugProgram2 from)
    {
        var found = new List<string>();
        if (from.EnumModules(out var all) != VSConstants.S_OK || all == null) return found;
        var one = new IDebugModule2[1];
        uint got = 0;
        while (all.Next(1, one, ref got) == VSConstants.S_OK && got == 1)
        {
            var info = new MODULE_INFO[1];
            if (one[0].GetInfo(enum_MODULE_INFO_FIELDS.MIF_URL, info) == VSConstants.S_OK && ProjectFiles.OnDrive(info[0].m_bstrUrl ?? "") is { } path)
                found.Add(path);
        }
        return found;
    }

    private static bool Has(DEBUG_PROPERTY_INFO found, enum_DBG_ATTRIB_FLAGS flag) => ((ulong)found.dwAttrib & (ulong)flag) == (ulong)flag;

    private static int Id(IDebugThread2 thread) => thread.GetThreadId(out var id) == VSConstants.S_OK ? (int)id : 0;

    private static string Name(IDebugThread2 thread)
    {
        var found = new THREADPROPERTIES100[1];
        var name =
            thread is IDebugThread100 named && named.GetThreadProperties100((uint)enum_THREADPROPERTY_FIELDS100.TPF100_DISPLAY_NAME, found) == VSConstants.S_OK
                ? found[0].bstrDisplayName ?? ""
                : "";
        return name.StartsWith("<", StringComparison.Ordinal) ? "" : name;
    }

    private sealed class Reader
    {
        private readonly IDebugStackFrame2? frame;
        private readonly SimpleProperties simple;
        private readonly IDebugExpressionContext2? context;

        public Reader(IDebugStackFrame2? frame, SimpleProperties simple)
        {
            this.frame = frame;
            this.simple = simple;
            if (frame != null && frame.GetExpressionContext(out var found) == VSConstants.S_OK) context = found;
        }

        public IEnumerable<DebugValue> Values()
        {
            var filter = LocalsAndArguments;
            return frame != null && frame.EnumProperties(ValueFlags, 10, ref filter, CallTime, out _, out var all) == VSConstants.S_OK && all != null
                ? Read(all, null)
                : Enumerable.Empty<DebugValue>();
        }

        private IEnumerable<DebugValue> Children(IDebugProperty2 property, string type)
        {
            var filter = Guid.Empty;
            return
                property.EnumChildren(ValueFlags, 10, ref filter, enum_DBG_ATTRIB_FLAGS.DBG_ATTRIB_ALL, null, CallTime, out var all) == VSConstants.S_OK
                && all != null
                ? Read(all, type)
                : Enumerable.Empty<DebugValue>();
        }

        private IEnumerable<DebugValue> Read(IEnumDebugPropertyInfo2 all, string? parent)
        {
            var one = new DEBUG_PROPERTY_INFO[1];
            while (all.Next(1, one, out var got) == VSConstants.S_OK && got == 1)
            {
                var found = one[0];
                var name = found.bstrName ?? "";
                if (Has(found, enum_DBG_ATTRIB_FLAGS.DBG_ATTRIB_CLASS)) continue;
                if (Has(found, enum_DBG_ATTRIB_FLAGS.DBG_ATTRIB_VALUE_ERROR) && parent != null && simple.Has(parent, name)) found = Field(found);
                string type = found.bstrType ?? "", value = found.bstrValue ?? "";
                var opens = Has(found, enum_DBG_ATTRIB_FLAGS.DBG_ATTRIB_OBJ_IS_EXPANDABLE) && value != "null" ? found.pProperty : null;
                yield return new DebugValue
                {
                    Name = name,
                    Type = type,
                    Value = opens == null || type.EndsWith("]", StringComparison.Ordinal) ? value : "",
                    Unread = Has(found, enum_DBG_ATTRIB_FLAGS.DBG_ATTRIB_VALUE_ERROR),
                    Open = opens == null ? (Func<IEnumerable<DebugValue>>?)null : () => Children(opens, type),
                };
            }
        }

        private DEBUG_PROPERTY_INFO Field(DEBUG_PROPERTY_INFO unread)
        {
            var read = new DEBUG_PROPERTY_INFO[1];
            return context != null
                && context.ParseText(unread.bstrFullName, enum_PARSEFLAGS.PARSE_EXPRESSION, 10, out var expression, out _, out _) == VSConstants.S_OK
                && expression.EvaluateSync(enum_EVALFLAGS.EVAL_NOSIDEEFFECTS, CallTime, null, out var result) == VSConstants.S_OK
                && result.GetPropertyInfo(ValueFlags, 10, CallTime, null, 0, read) == VSConstants.S_OK ? read[0] : unread;
        }
    }
}
