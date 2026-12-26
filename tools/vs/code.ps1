param([string]$File, [int]$From, [int]$To, [string]$Insert, [switch]$Menu, [switch]$CloseChats, [switch]$Documents, [string]$Find, [string]$Replace)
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
if ($CloseChats) {
    $read = { param($Of, $Name) [System.__ComObject].InvokeMember($Name, 'GetProperty', $null, $Of, $null) }
    $chats = @(& $read $studio 'Windows' | Where-Object { (& $read $_ 'ObjectKind') -eq '{4C1D7C7E-0D56-4E0B-8B57-3E7B5B2F6A11}' })
    $chats | ForEach-Object { $null = [System.__ComObject].InvokeMember('Close', 'InvokeMethod', $null, $_, @(2)) }
    "$($chats.Count) chats closed"
    return
}
if ($Documents) {
    $studio.Documents | ForEach-Object FullName
    return
}
if ($Menu) {
    $studio.CommandBars.Item('Code Window').Controls | Where-Object Caption -eq 'Claude Code' | ForEach-Object { $_.Controls } | Where-Object Visible | ForEach-Object Caption
    return
}
if ($Find) {
    $proposal = $studio.Documents | Where-Object FullName -match 'ClaudeCodeUnofficial\\.*\\after\\' | Select-Object -First 1
    if (-not $proposal) { throw "No proposal is open. Documents: $(($studio.Documents | ForEach-Object FullName) -join ', ')" }
    $text = $proposal.Object('TextDocument')
    $all = $text.StartPoint.CreateEditPoint().GetText($text.EndPoint)
    $at = $all.Replace("`r`n", "`n").IndexOf($Find)
    if ($at -lt 0) { throw "Not in $($proposal.FullName): $Find. It has: $all" }
    if ($Replace) {
        $point = $text.StartPoint.CreateEditPoint()
        $point.CharRight($at)
        $point.ReplaceText($Find.Length, $Replace, 0)
    }
    $text.StartPoint.CreateEditPoint().GetText($text.EndPoint)
    return
}
if ($File) { [void]$studio.ItemOperations.OpenFile($File) }
$selection = $studio.ActiveDocument.Selection
if ($Insert) {
    $selection.StartOfDocument($false)
    $selection.Insert($Insert)
}
if ($From) {
    $selection.MoveToLineAndOffset($From, 1, $false)
    if ($To) { $selection.MoveToLineAndOffset($To, 1, $true) }
}
"$($selection.TopLine)-$($selection.BottomLine) saved=$($studio.ActiveDocument.Saved) $($studio.ActiveDocument.Name)"
