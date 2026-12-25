param([string]$File, [int]$From, [int]$To, [string]$Insert, [switch]$Menu, [switch]$CloseChats)
$ErrorActionPreference = 'Stop'
$source = @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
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
$id = [int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))
$studio = [RunningVisualStudio]::Find($id)
if (-not $studio) { throw 'The test Visual Studio is not running or not ready.' }
if ($CloseChats) {
    $studio.Windows.Item('{4C1D7C7E-0D56-4E0B-8B57-3E7B5B2F6A11}').Close(2)
}
if ($Menu) {
    $studio.CommandBars.Item('Code Window').Controls | Where-Object Caption -eq 'Claude Code' | ForEach-Object { $_.Controls } | Where-Object Visible | ForEach-Object Caption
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
