param([string]$Pane, [int]$Rows, [int]$From, [int]$To, [switch]$Menu)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'studio.ps1')
$studio.ExecuteCommand('View.Output')
if ($Menu) {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    Add-Type -Namespace Native -Name Keys -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr key, IntPtr more);'
    $automation = [Windows.Automation.AutomationElement]
    $popup = [Windows.Automation.AndCondition]::new(
        [Windows.Automation.PropertyCondition]::new($automation::ProcessIdProperty, $id),
        [Windows.Automation.PropertyCondition]::new($automation::ClassNameProperty, 'Popup'))
    $isItem = [Windows.Automation.PropertyCondition]::new($automation::ControlTypeProperty, [Windows.Automation.ControlType]::MenuItem)
    $window = (Get-Process -Id $id).MainWindowHandle
    for ($try = 0; -not $names -and $try -lt 10; $try++) {
        $null = [Native.Keys]::PostMessage($window, 0x100, [IntPtr]0x5D, [IntPtr]1)
        $null = [Native.Keys]::PostMessage($window, 0x101, [IntPtr]0x5D, [IntPtr]::new(0xC0000001L))
        Start-Sleep -Milliseconds 1000
        $names = @($automation::RootElement.FindAll('Children', $popup) | ForEach-Object { $_.FindAll('Descendants', $isItem) } | ForEach-Object { $_.Current.Name })
    }
    $null = [Native.Keys]::PostMessage($window, 0x100, [IntPtr]0x1B, [IntPtr]1)
    $names
    return
}
$output = [System.__ComObject].InvokeMember('Object', 'GetProperty', $null, $studio.Windows.Item('{34E76E81-EE4A-11D0-AE2E-00A0C90FFFC3}'), $null)
$target = $output.OutputWindowPanes | Where-Object Name -eq $Pane | Select-Object -First 1
if (-not $target) { $target = $output.OutputWindowPanes.Add($Pane) }
$target.Activate()
$text = $target.TextDocument
if ($Rows) {
    $before = $text.EndPoint.Line
    $target.OutputString((1..$Rows | ForEach-Object { "row $_ @`"Order.cs`"" } | Out-String))
    for ($try = 0; $text.EndPoint.Line -lt $before + $Rows -and $try -lt 50; $try++) { Start-Sleep -Milliseconds 100 }
}
if ($From) {
    $text.Selection.MoveToLineAndOffset($From, 1)
    $text.Selection.MoveToLineAndOffset($To + 1, 1, $true)
}
$text.StartPoint.CreateEditPoint().GetText($text.EndPoint)
