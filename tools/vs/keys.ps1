param([string]$Keys, [int]$Wheel)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
public static class KeySender
{
    delegate bool Visit(IntPtr window, IntPtr extra);
    [StructLayout(LayoutKind.Sequential)] struct Box { public int left, top, right, bottom; }
    [StructLayout(LayoutKind.Sequential)] struct Info { public int size, flags; public IntPtr active, focus, capture, menu, move, caret; public Box box; }
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Visit visit, IntPtr extra);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Box box);
    [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(int thread, ref Info info);
    [DllImport("user32.dll", SetLastError = true)] static extern bool AttachThreadInput(int from, int to, bool attach);
    [DllImport("user32.dll", SetLastError = true)] static extern bool SetKeyboardState(byte[] state);
    [DllImport("user32.dll", SetLastError = true)] static extern bool PostMessageW(IntPtr window, int message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern int MapVirtualKeyW(int key, int kind);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeoutW(IntPtr window, int message, IntPtr wParam, IntPtr lParam, int flags, int wait, out IntPtr result);
    [DllImport("kernel32.dll")] static extern int GetCurrentThreadId();
    static string ClassOf(IntPtr window) { var name = new StringBuilder(200); GetClassNameW(window, name, 200); return name.ToString(); }
    static int ThreadOf(IntPtr window) { int process; return GetWindowThreadProcessId(window, out process); }
    static IntPtr Find(IntPtr main, string kind)
    {
        var found = IntPtr.Zero;
        EnumChildWindows(main, (window, extra) => { if (IsWindowVisible(window) && ClassOf(window) == kind) found = window; return found == IntPtr.Zero; }, IntPtr.Zero);
        if (found == IntPtr.Zero) throw new Exception("There is no window " + kind + ".");
        return found;
    }
    static IntPtr FocusOf(IntPtr main)
    {
        var info = new Info(); info.size = Marshal.SizeOf(info);
        GetGUIThreadInfo(ThreadOf(main), ref info);
        return info.focus == IntPtr.Zero ? main : info.focus;
    }
    static void WaitUntilCalm(IntPtr main, int needed)
    {
        var limit = DateTime.UtcNow.AddSeconds(20);
        for (var calm = 0; calm < needed && DateTime.UtcNow < limit; Thread.Sleep(50))
        {
            var began = DateTime.UtcNow; IntPtr result;
            SendMessageTimeoutW(main, 0, IntPtr.Zero, IntPtr.Zero, 0, 5000, out result);
            calm = (DateTime.UtcNow - began).TotalMilliseconds < 40 ? calm + 1 : 0;
        }
    }
    public static string Press(IntPtr main, int[] keys)
    {
        WaitUntilCalm(main, 10);
        var target = FocusOf(main);
        var threads = new HashSet<int> { ThreadOf(main), ThreadOf(target) };
        foreach (var thread in threads) if (!AttachThreadInput(GetCurrentThreadId(), thread, true)) throw new Win32Exception();
        try
        {
            var state = new byte[256];
            foreach (var key in keys) state[key] = 0x80;
            if (Array.IndexOf(keys, 0x11) >= 0) state[0xA2] = 0x80;
            if (Array.IndexOf(keys, 0x12) >= 0) state[0xA4] = 0x80;
            if (!SetKeyboardState(state)) throw new Win32Exception();
            var alt = Array.IndexOf(keys, 0x12) >= 0;
            var last = keys[keys.Length - 1];
            var code = 1 | MapVirtualKeyW(last, 0) << 16 | (alt ? 1 << 29 : 0);
            if (!PostMessageW(target, alt ? 0x104 : 0x100, (IntPtr)last, (IntPtr)code)) throw new Win32Exception();
            Thread.Sleep(250);
            WaitUntilCalm(main, 3);
            PostMessageW(FocusOf(main), alt ? 0x105 : 0x101, (IntPtr)last, (IntPtr)unchecked((int)((uint)code | 0xC0000000)));
            Thread.Sleep(50);
            SetKeyboardState(new byte[256]);
            Thread.Sleep(150);
        }
        finally { foreach (var thread in threads) AttachThreadInput(GetCurrentThreadId(), thread, false); }
        return "sent to " + ClassOf(target);
    }
    public static string Turn(IntPtr main, int steps)
    {
        var page = Find(main, "Chrome_RenderWidgetHostHWND");
        Box box; GetWindowRect(page, out box);
        var at = (box.left + box.right) / 2 & 0xFFFF | ((box.top + box.bottom) / 2) << 16;
        PostMessageW(page, 0x20A, (IntPtr)(steps * 120 << 16 | 8), (IntPtr)at);
        return page + " " + ClassOf(page);
    }
}
'@
$main = (Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))).MainWindowHandle
if ($Wheel) { [KeySender]::Turn($main, $Wheel); return }
$names = @{ Ctrl = 0x11; Alt = 0x12; Enter = 0x0D; Escape = 0x1B; Up = 0x26; Down = 0x28; '\' = 0xDC }
foreach ($part in $Keys -split ', *') {
    $pressed = $part -split '\+' | ForEach-Object { if ($names.ContainsKey($_)) { $names[$_] } else { [int][char]$_.ToUpperInvariant() } }
    [KeySender]::Press($main, [int[]]@($pressed))
}
