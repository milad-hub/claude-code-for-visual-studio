param([switch]$Start, [switch]$Stop, [switch]$Mode, [string]$Read)
$ErrorActionPreference = 'Stop'
$source = @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[ComImport, Guid("00000016-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IOleMessageFilter
{
    [PreserveSig] int HandleInComingCall(int type, IntPtr caller, int ticks, IntPtr info);
    [PreserveSig] int RetryRejectedCall(IntPtr callee, int ticks, int type);
    [PreserveSig] int MessagePending(IntPtr callee, int ticks, int type);
}
public sealed class WaitWhileBusy : IOleMessageFilter
{
    [DllImport("ole32.dll")] static extern int CoRegisterMessageFilter(IOleMessageFilter filter, out IOleMessageFilter before);
    public static void Start() { IOleMessageFilter before; Marshal.ThrowExceptionForHR(CoRegisterMessageFilter(new WaitWhileBusy(), out before)); }
    public int HandleInComingCall(int type, IntPtr caller, int ticks, IntPtr info) { return 0; }
    public int RetryRejectedCall(IntPtr callee, int ticks, int type) { return ticks < 10000 ? 200 : -1; }
    public int MessagePending(IntPtr callee, int ticks, int type) { return 2; }
}
public static class RunningVisualStudio
{
    [DllImport("ole32.dll")] static extern int GetRunningObjectTable(int reserved, out IRunningObjectTable table);
    [DllImport("ole32.dll")] static extern int CreateBindCtx(int reserved, out IBindCtx context);
    public static object Find(int process)
    {
        IRunningObjectTable table; IBindCtx context; IEnumMoniker all;
        GetRunningObjectTable(0, out table); CreateBindCtx(0, out context); table.EnumRunning(out all);
        var one = new IMoniker[1];
        while (all.Next(1, one, IntPtr.Zero) == 0)
        {
            string name; one[0].GetDisplayName(context, null, out name);
            object found;
            if (name.StartsWith("!VisualStudio.DTE.") && name.EndsWith(":" + process) && table.GetObject(one[0], out found) == 0) return found;
        }
        return null;
    }
}
'@
Add-Type -TypeDefinition $source
[WaitWhileBusy]::Start()
$id = [int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))
$studio = [RunningVisualStudio]::Find($id)
if (-not $studio) { throw 'The test Visual Studio is not running or not ready.' }
if ($Read) { $studio.Debugger.GetExpression($Read, $false, 3000).Value; return }
if ($Start) { $studio.Debugger.Go($false) }
if ($Stop) { $studio.Debugger.Stop($false) }
@{ 1 = 'off'; 2 = 'stopped'; 3 = 'running' }[[int]$studio.Debugger.CurrentMode]
