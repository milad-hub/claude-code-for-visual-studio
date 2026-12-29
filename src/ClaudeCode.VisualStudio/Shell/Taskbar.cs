using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace ClaudeCode.VisualStudio;

internal static class Taskbar
{
    private const uint TaskbarButton = 2;
    private const uint Times = 3;
    private const int AsBefore = 9;

    public static bool InFront()
    {
        GetWindowThreadProcessId(GetForegroundWindow(), out var front);
        using (var own = Process.GetCurrentProcess()) return front == own.Id;
    }

    public static void Flash()
    {
        if (!(Application.Current?.MainWindow is { } window)) return;
        var info = new FlashInfo
        {
            Size = (uint)Marshal.SizeOf<FlashInfo>(),
            Window = new WindowInteropHelper(window).Handle,
            Flags = TaskbarButton,
            Count = Times,
        };
        FlashWindowEx(ref info);
    }

    public static void Restore(Window window) => ShowWindow(new WindowInteropHelper(window).Handle, AsBefore);

    [StructLayout(LayoutKind.Sequential)]
    private struct FlashInfo
    {
        public uint Size;
        public IntPtr Window;
        public uint Flags;
        public uint Count;
        public uint Timeout;
    }

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool FlashWindowEx(ref FlashInfo info);

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ShowWindow(IntPtr window, int how);

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out int process);
}
