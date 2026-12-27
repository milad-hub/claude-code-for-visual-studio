param([int]$Select = -1, [switch]$Behind)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))
$window = [Windows.Automation.AutomationElement]::FromHandle($studio.MainWindowHandle)
$isTab = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::TabItem)
$tabs = @($window.FindAll('Descendants', $isTab) | Where-Object { $_.Current.Name -eq 'Claude Code' })
if ($Select -lt 0 -and -not $Behind) { $tabs.Count; return }
$pattern = [Windows.Automation.SelectionItemPattern]::Pattern
$found = @($tabs | Where-Object { if ($Behind) { -not $_.GetCurrentPattern($pattern).Current.IsSelected } else { $_.Current.AutomationId -like "*:${Select}:0:*" } })
if ($found.Count -ne 1) { throw "$($found.Count) of $($tabs.Count) tabs match." }
$found[0].GetCurrentPattern($pattern).Select()
