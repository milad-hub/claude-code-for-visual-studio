param([string]$Pick)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'studio.ps1')
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$automation = [Windows.Automation.AutomationElement]
$own = [Windows.Automation.PropertyCondition]::new($automation::ProcessIdProperty, $id)
$items = [Windows.Automation.PropertyCondition]::new($automation::ControlTypeProperty, [Windows.Automation.ControlType]::MenuItem)
$studio.ActiveDocument.Activate()
$studio.ExecuteCommand('View.QuickActions')
$found = @()
$steady = 0
for ($i = 0; $steady -lt 5 -and $i -lt 100; $i++) {
    Start-Sleep -Milliseconds 100
    $before = $found.Count
    $found = @($automation::RootElement.FindAll('Children', $own) | Where-Object { $_.Current.ClassName -eq 'Popup' } | ForEach-Object { $_.FindAll('Descendants', $items) } | Where-Object { $_.Current.Name -notmatch '^Loading' })
    $steady = if ($found -and $found.Count -eq $before) { $steady + 1 } else { 0 }
}
$found | ForEach-Object { $_.Current.Name }
if ($Pick) { ($found | Where-Object { $_.Current.Name -eq $Pick } | Select-Object -First 1).GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
else { $studio.ExecuteCommand('Edit.SelectionCancel') }
