param([string]$Command, [string]$Arguments = '', [string]$Solution, [switch]$Building)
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
if ($Solution) {
    for ($i = 0; -not $studio.Solution -and $i -lt 40; $i++) { Start-Sleep -Milliseconds 500 }
    $studio.Solution.Close($false)
    $studio.Solution.Open($Solution)
    $studio.Solution.FullName
}
elseif ($Building) { $studio.Solution.SolutionBuild.BuildState -eq 2 }
else { $studio.ExecuteCommand($Command, $Arguments) }
