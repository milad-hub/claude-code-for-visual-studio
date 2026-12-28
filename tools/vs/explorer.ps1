param([string]$Select, [string]$Menu)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'studio.ps1')
if ($Menu) {
    $Menu -split '\|' | Where-Object { 'Add to Claude Code Chat' -in ($studio.CommandBars.Item($_).Controls | ForEach-Object Caption) }
    return
}
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$studio.ExecuteCommand('View.SolutionExplorer')
$window = [Windows.Automation.AutomationElement]::FromHandle((Get-Process -Id $id).MainWindowHandle)
$isTree = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Tree)
$isItem = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::TreeItem)
$tree = $window.FindAll('Descendants', $isTree) | Where-Object { $_.Current.AutomationId -eq 'SolutionExplorer' -or $_.Current.Name -like 'Solution Explorer - Folder View*' } | Select-Object -First 1
if (-not $tree) { throw 'Solution Explorer shows nothing.' }
$picked = @()
foreach ($name in $Select -split '\|') {
    $item = $tree.FindFirst('Descendants', $isItem)
    foreach ($part in $name -split '/') {
        $folds = $item.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern)
        if ($folds.Current.ExpandCollapseState -eq 'Collapsed') { $folds.Expand() }
        for ($try = 0; $try -lt 50; $try++) {
            $inside = @($item.FindAll('Children', $isItem))
            $next = $inside | Where-Object { "$($_.Current.Name) " -like "*$part *" } | Select-Object -First 1
            if ($next) { break }
            Start-Sleep -Milliseconds 100
        }
        if (-not $next) { throw "$part of $name is not there, only: $(($inside | ForEach-Object { $_.Current.Name }) -join ', ')" }
        $item = $next
    }
    $picked += $item.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern)
}
$picked[0].Select()
$picked | Select-Object -Skip 1 | ForEach-Object { $_.AddToSelection() }
"selected: $($studio.SelectedItems.Count)"
