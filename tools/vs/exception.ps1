param([switch]$Click, [switch]$List)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$id = [int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))
$automation = [Windows.Automation.AutomationElement]
$own = [Windows.Automation.PropertyCondition]::new($automation::ProcessIdProperty, $id)
$windows = @($automation::RootElement.FindAll('Children', $own))
$all = @($windows | ForEach-Object { $_.FindAll('Descendants', [Windows.Automation.PropertyCondition]::new($automation::ControlTypeProperty, [Windows.Automation.ControlType]::Button)) })
$known = $all | Where-Object { $_.Current.Name -eq 'Copy Details' } | Select-Object -First 1
$row = @($all | Where-Object { $known -and [Math]::Abs($_.Current.BoundingRectangle.Y - $known.Current.BoundingRectangle.Y) -lt 4 } | Sort-Object { $_.Current.BoundingRectangle.X })
if ($List) { $row | ForEach-Object { "$($_.Current.Name) ($($_.Current.AutomationId))" }; return }
$found = $row | Where-Object { $_.Current.Name -eq 'Ask Claude Code' } | Select-Object -First 1
if (-not $found) { '{"shown":false}'; return }
@{ shown = $true; first = $row[0].Current.Name -eq $found.Current.Name; keyboard = $found.Current.IsKeyboardFocusable } | ConvertTo-Json -Compress
if ($Click) { $found.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
