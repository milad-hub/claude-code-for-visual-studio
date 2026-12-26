using System;
using System.Runtime.InteropServices;

namespace ClaudeCode.VisualStudio;

internal static class Dictation
{
    private const byte WindowsKey = 0x5B;
    private const byte HKey = 0x48;
    private const uint Release = 2;

    public static void Start()
    {
        keybd_event(WindowsKey, 0, 0, UIntPtr.Zero);
        keybd_event(HKey, 0, 0, UIntPtr.Zero);
        keybd_event(HKey, 0, Release, UIntPtr.Zero);
        keybd_event(WindowsKey, 0, Release, UIntPtr.Zero);
    }

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("user32.dll")]
    private static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
}
