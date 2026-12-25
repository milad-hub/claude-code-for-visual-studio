$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))) -ErrorAction SilentlyContinue
if (-not $studio -or $studio.ProcessName -ne 'devenv') { 'The test Visual Studio is not running.'; return }
$null = $studio.CloseMainWindow()
if (-not $studio.WaitForExit(8000)) {
    $window = [Windows.Automation.AutomationElement]::FromHandle($studio.MainWindowHandle)
    $button = $window.FindFirst('Descendants', [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, "Don't Save"))
    if ($button) { $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
    if (-not $studio.WaitForExit(20000)) { throw 'The test Visual Studio did not close.' }
}
'The test Visual Studio is closed.'
