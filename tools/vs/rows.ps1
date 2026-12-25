param([string]$Match = '')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$element = [Windows.Automation.AutomationElement]
$studio = [int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))
$list = $element::RootElement.FindAll('Children', [Windows.Automation.PropertyCondition]::new($element::ProcessIdProperty, $studio)) |
    ForEach-Object { $_.FindFirst('Descendants', [Windows.Automation.PropertyCondition]::new($element::AutomationIdProperty, 'Tracking List View')) } | Where-Object { $_ } | Select-Object -First 1
if (-not $list) { throw 'The Error List is not open.' }
$rows = @($list.FindAll('Descendants', [Windows.Automation.PropertyCondition]::new($element::ControlTypeProperty, [Windows.Automation.ControlType]::DataItem)))
foreach ($row in $rows) {
    $item = $row.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern)
    if ($Match -and $row.Current.Name -match $Match) { $item.AddToSelection() }
    elseif ($item.Current.IsSelected) { $item.RemoveFromSelection() }
}
if ($Match) { "selected: $(@($rows | Where-Object { $_.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected }).Count)" }
else { $rows | ForEach-Object { $_.Current.Name } }
