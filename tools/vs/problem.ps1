param([switch]$Retry)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Foreground
{
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);
    public static bool Is(int process) { int owner; GetWindowThreadProcessId(GetForegroundWindow(), out owner); return owner == process; }
}
'@
$id = [int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))
$studio = [Windows.Automation.AutomationElement]::FromHandle((Get-Process -Id $id).MainWindowHandle)
function Find-Element($Name, $Type) {
    $studio.FindFirst('Descendants', [Windows.Automation.AndCondition]::new(@(
        [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, $Name),
        [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, $Type))))
}
$button = Find-Element 'Retry' ([Windows.Automation.ControlType]::Button)
if (-not $button) { '{"shown":false}'; return }
$link = Find-Element 'Download WebView2 from Microsoft' ([Windows.Automation.ControlType]::Hyperlink)
@{ shown = $true; text = $button.Current.HelpText; keyboard = $button.Current.IsKeyboardFocusable; focused = $button.Current.HasKeyboardFocus; active = [Foreground]::Is($id); link = [bool]$link } | ConvertTo-Json -Compress
if ($Retry) { $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
