param([int]$Select = -1, [switch]$Behind, [switch]$Names)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))
$window = [Windows.Automation.AutomationElement]::FromHandle($studio.MainWindowHandle)
$isTab = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::TabItem)
$chat = '4c1d7c7e-0d56-4e0b-8b57-3e7b5b2f6a11'
$isChat = { if ($_.Current.AutomationId) { $_.Current.AutomationId -like "*$chat*" } else { $_.Current.Name -notmatch '\.\w+( \(proposed\))?\W?$' } }
$tabs = @($window.FindAll('Descendants', $isTab) | Where-Object $isChat)
if ($Names) { [Console]::OutputEncoding = [Text.Encoding]::UTF8; $tabs.Current.Name; return }
if ($Select -lt 0 -and -not $Behind) { $tabs.Count; return }
$pattern = [Windows.Automation.SelectionItemPattern]::Pattern
$found = @($tabs | Where-Object { if ($Behind) { -not $_.GetCurrentPattern($pattern).Current.IsSelected } else { $_.Current.AutomationId -like "*:${Select}:0:*" } })
if ($found.Count -ne 1) { throw "$($found.Count) of $($tabs.Count) tabs match." }
$found[0].GetCurrentPattern($pattern).Select()
