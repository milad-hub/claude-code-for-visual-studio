$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))) -ErrorAction SilentlyContinue
if (-not $studio -or $studio.ProcessName -ne 'devenv') { 'The test Visual Studio is not running.'; return }
$null = $studio.CloseMainWindow()
$until = (Get-Date).AddSeconds(45)
while (-not $studio.WaitForExit(4000)) {
    if ((Get-Date) -gt $until) { throw 'The test Visual Studio did not close.' }
    try {
        $window = [Windows.Automation.AutomationElement]::FromHandle($studio.MainWindowHandle)
        $find = { param($name) $window.FindFirst('Descendants', [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty, $name)) }
        $button = & $find $(if (& $find 'Do you want to stop debugging?') { 'Yes' } else { "Don't Save" })
        if ($button) { $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
    }
    catch { "Waiting: $($_.Exception.InnerException.GetType().Name)" }
    $studio.Refresh()
    if ($studio.WaitForExit(0)) { break }
    try { $null = $studio.CloseMainWindow() }
    catch [InvalidOperationException] { break }
}
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue (Join-Path $PSScriptRoot '..\..\.vs\live-check.slnx')
'The test Visual Studio is closed.'
