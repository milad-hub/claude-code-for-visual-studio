param([Parameter(Mandatory)][string]$Title, [int]$Seconds = 50)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$automation = [Windows.Automation.AutomationElement]
$id = [int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))
$own = [Windows.Automation.PropertyCondition]::new($automation::ProcessIdProperty, $id)
$answers = 'Skip and add accounts later.', 'Maybe later', 'Start Visual Studio'
$last = $answers[-1]
$started = $false
$until = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $until) {
    $windows = @($automation::RootElement.FindAll('Children', $own))
    if ($windows | Where-Object { $_.Current.Name -like "*$Title*Microsoft Visual Studio*" }) { "$Title is open"; return }
    if ($started) { Start-Sleep 1; continue }
    foreach ($window in $windows) {
        foreach ($answer in $answers) {
            $button = $window.FindFirst('Descendants', [Windows.Automation.PropertyCondition]::new($automation::NameProperty, $answer))
            $press = $null
            if ($button -and $button.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$press)) {
                $press.Invoke()
                "pressed: $answer"
                $started = $answer -eq $last
            }
        }
    }
    Start-Sleep 2
}
foreach ($window in $automation::RootElement.FindAll('Children', $own)) { "window: $($window.Current.Name) [$($window.Current.ClassName)] $($window.Current.BoundingRectangle) enabled $($window.Current.IsEnabled)" }
throw "$Title did not open."
