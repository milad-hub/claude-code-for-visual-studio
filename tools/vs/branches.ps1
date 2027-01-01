param([switch]$Open, [switch]$Typed)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Popup
{
    [StructLayout(LayoutKind.Sequential)] struct Info { public int size, flags; public IntPtr active, focus, capture, menu, move, caret; public int left, top, right, bottom; }
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(int thread, ref Info info);
    public static IntPtr Of(IntPtr main)
    {
        int process;
        var info = new Info();
        info.size = Marshal.SizeOf(info);
        GetGUIThreadInfo(GetWindowThreadProcessId(main, out process), ref info);
        return info.capture;
    }
}
'@
$main = (Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))).MainWindowHandle
$automation = [Windows.Automation.AutomationElement]
if ($Open) {
    $button = $automation::FromHandle($main).FindFirst('Descendants', [Windows.Automation.PropertyCondition]::new($automation::AutomationIdProperty, 'CurrentBranchSccCompartment'))
    if (-not $button) { throw 'The status bar shows no branch.' }
    $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
}
if ($Typed) {
    $popup = [Popup]::Of($main)
    if ($popup -eq [IntPtr]::Zero) { throw 'The list of branches is not open.' }
    $box = $automation::FromHandle($popup).FindFirst('Descendants', [Windows.Automation.PropertyCondition]::new($automation::ControlTypeProperty, [Windows.Automation.ControlType]::Edit))
    if (-not $box) { throw 'The list of branches has no search box.' }
    $box.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
}
