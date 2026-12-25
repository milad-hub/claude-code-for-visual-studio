param([int]$Seconds = 40, [string]$Ready)
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
public sealed class Flashes : NativeWindow
{
    [DllImport("user32.dll")] static extern bool RegisterShellHookWindow(IntPtr window);
    [DllImport("user32.dll")] static extern int RegisterWindowMessage(string name);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int how);
    readonly int hook = RegisterWindowMessage("SHELLHOOK");
    readonly int wanted;
    public int Count;
    public Flashes(int process) { wanted = process; CreateHandle(new CreateParams()); RegisterShellHookWindow(Handle); }
    public static void Minimize(IntPtr window) { ShowWindow(window, 6); }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    public static int Front() { int process; GetWindowThreadProcessId(GetForegroundWindow(), out process); return process; }
    protected override void WndProc(ref Message m)
    {
        int process;
        if (m.Msg == hook && (int)m.WParam == 0x8006 && GetWindowThreadProcessId(m.LParam, out process) != 0 && process == wanted) Count++;
        base.WndProc(ref m);
    }
}
'@
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))
[Flashes]::Minimize($studio.MainWindowHandle)
$flashes = [Flashes]::new($studio.Id)
if ($Ready) { Set-Content $Ready 'ready' }
$until = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $until -and -not $flashes.Count) { [System.Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 50 }
"flashes: $($flashes.Count)$(if ([Flashes]::Front() -eq $studio.Id) { ', in front' })"
