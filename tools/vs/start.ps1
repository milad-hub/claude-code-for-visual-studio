param(
    [Parameter(Mandatory)][string]$Target,
    [string]$Vsix,
    [string]$RootSuffix = 'AgentSession',
    [string]$VisualStudio = 'D:\Microsoft Visual Studio\18\Community',
    [int]$Port = 9333,
    [string]$Data,
    [switch]$FirstLayout,
    [switch]$RealClaude
)
$ErrorActionPreference = 'Stop'
if (-not $RootSuffix) { throw 'A root suffix is required, so your main Visual Studio is never touched.' }
$ide = Join-Path $VisualStudio 'Common7\IDE'
$state = New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot '..\..\tmp')
$pidFile = Join-Path $state 'test-vs.pid'
if (Test-Path $pidFile) { $null = & (Join-Path $PSScriptRoot 'close.ps1') }
if ($Vsix) {
    $began = Get-Date
    $file = (Resolve-Path $Vsix).Path
    $install = Start-Process (Join-Path $ide 'VSIXInstaller.exe') -ArgumentList '/quiet', "/rootSuffix:$RootSuffix", "`"$file`"" -PassThru -Wait
    if ($install.ExitCode) { throw "The install failed with code $($install.ExitCode)." }
    "installed after $([int]((Get-Date) - $began).TotalSeconds) s"
    $update = Start-Process (Join-Path $ide 'devenv.exe') -ArgumentList '/rootsuffix', $RootSuffix, '/updateconfiguration' -PassThru
    $null = $update.WaitForExit(60000)
    "configured after $([int]((Get-Date) - $began).TotalSeconds) s"
}
Get-ChildItem env: | Where-Object Name -Like 'CLAUDE*' | ForEach-Object { Remove-Item "env:$($_.Name)" }
if ($FirstLayout) { Remove-Item (Join-Path $env:APPDATA "Microsoft\VisualStudio\*$RootSuffix\WindowLayouts\*.winprf") }
if ($Data -and -not $RealClaude) { $env:CLAUDE_CONFIG_DIR = Join-Path $Data 'config' }
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $(if ($Data) { $Data } else { $state.FullName }) 'webview2'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$Port"
$process = Start-Process (Join-Path $ide 'devenv.exe') -ArgumentList '/rootsuffix', $RootSuffix, '/log', "`"$(Join-Path $state.FullName 'activity.xml')`"", "`"$((Resolve-Path $Target).Path)`"" -PassThru
Set-Content $pidFile $process.Id
$until = (Get-Date).AddSeconds(60)
do { Start-Sleep 2; $process.Refresh() } while (-not $process.MainWindowTitle -and (Get-Date) -lt $until)
"Test Visual Studio: $($process.Id) $($process.MainWindowTitle)"
