param([string]$Command, [string]$Arguments = '', [string]$Solution, [switch]$Building)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'studio.ps1')
if ($Solution) {
    for ($i = 0; -not $studio.Solution -and $i -lt 40; $i++) { Start-Sleep -Milliseconds 500 }
    $studio.Solution.Close($false)
    $studio.Solution.Open($Solution)
    $studio.Solution.FullName
}
elseif ($Building) { $studio.Solution.SolutionBuild.BuildState -eq 2 }
else { $studio.ExecuteCommand($Command, $Arguments) }
