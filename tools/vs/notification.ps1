param([Parameter(Mandatory)][string]$Text, [Parameter(Mandatory)][string]$Ready, [int]$Seconds = 40)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class Desk
{
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string kind, string title);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
    public static int OwnerOf(IntPtr window) { int owner; GetWindowThreadProcessId(window, out owner); return owner; }
    public static int Front() { return OwnerOf(GetForegroundWindow()); }
    public static List<IntPtr> Of(int[] processes)
    {
        const string kind = "Windows.UI.Core.CoreWindow";
        var all = new List<IntPtr>();
        for (var one = FindWindowExW(IntPtr.Zero, IntPtr.Zero, kind, null); one != IntPtr.Zero; one = FindWindowExW(IntPtr.Zero, one, kind, null))
            if (Array.IndexOf(processes, OwnerOf(one)) >= 0) all.Add(one);
        return all;
    }
}
'@
$automation = [Windows.Automation.AutomationElement]
$named = [Windows.Automation.PropertyCondition]::new($automation::NameProperty, $Text)
$banner = [Windows.Automation.PropertyCondition]::new($automation::ClassNameProperty, 'FlexibleToastView')
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))
$shell = [int[]]@((Get-Process ShellExperienceHost).Id)
$null = [Desk]::ShowWindow($studio.MainWindowHandle, 6)
Set-Content $Ready 'ready'
$until = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $until) {
    foreach ($window in [Desk]::Of($shell)) {
        $here = $automation::FromHandle($window)
        if (-not $here.FindFirst('Descendants', $named)) { continue }
        Start-Sleep 1
        $here.FindFirst('Descendants', $banner).GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
        Start-Sleep 2
        "pressed, minimized: $([Desk]::IsIconic($studio.MainWindowHandle)), in front: $([Desk]::Front() -eq $studio.Id)"
        return
    }
    Start-Sleep -Milliseconds 200
}
'no notification'
