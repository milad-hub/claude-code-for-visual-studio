param([Parameter(Mandatory)][string]$Line)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
public static class HiddenDesktop
{
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Startup { public int size; public string reserved, desktop, title; public int x, y, width, height, columns, rows, fill, flags; public short show, more; public IntPtr extra, input, output, error; }
    [StructLayout(LayoutKind.Sequential)]
    struct Started { public IntPtr process, thread; public int processId, threadId; }
    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr CreateDesktopW(string name, IntPtr device, IntPtr mode, int flags, uint access, IntPtr security);
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CreateProcessW(string file, StringBuilder line, IntPtr security, IntPtr threadSecurity, bool inherit, int flags, IntPtr environment, string folder, ref Startup startup, out Started started);
    public static int Start(string line)
    {
        const uint all = 0x10000000;
        const int useHandles = 0x100, noWindow = 0x08000000;
        if (CreateDesktopW("claude-code-user-flows", IntPtr.Zero, IntPtr.Zero, 0, all, IntPtr.Zero) == IntPtr.Zero) throw new Win32Exception();
        var startup = new Startup { desktop = @"WinSta0\claude-code-user-flows", flags = useHandles, output = GetStdHandle(-11), error = GetStdHandle(-12) };
        startup.size = Marshal.SizeOf(startup);
        if (!CreateProcessW(null, new StringBuilder(line), IntPtr.Zero, IntPtr.Zero, true, noWindow, IntPtr.Zero, null, ref startup, out var started)) throw new Win32Exception();
        return started.processId;
    }
}
'@
$process = Get-Process -Id ([HiddenDesktop]::Start($Line))
$null = $process.Handle
try { while (-not $process.WaitForExit(500)) { } } finally { if (-not $process.HasExited) { $process.Kill() } }
exit $process.ExitCode
