param([switch]$Start, [switch]$Stop, [switch]$Mode, [string]$Read)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'studio.ps1')
if ($Read) { $studio.Debugger.GetExpression($Read, $false, 3000).Value; return }
if ($Start) { $studio.Debugger.Go($false) }
if ($Stop) { $studio.Debugger.Stop($false) }
@{ 1 = 'off'; 2 = 'stopped'; 3 = 'running' }[[int]$studio.Debugger.CurrentMode]
