using System;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace ClaudeCode.Core;

internal static class RealPath
{
    private const uint ShareAll = 7;
    private const uint OpenExisting = 3;
    private const uint OpenFolders = 0x02000000;
    private const int MaxLength = 32_768;

    public static string? Of(string path)
    {
        var known = path.TrimEnd('\\');
        var rest = "";
        while (!File.Exists(known) && !Directory.Exists(known + "\\"))
        {
            var cut = known.LastIndexOf('\\');
            if (cut < 0) return path;
            rest = known.Substring(cut) + rest;
            known = known.Substring(0, cut);
        }
        return Followed(known) is { } real ? real.TrimEnd('\\') + rest : null;
    }

    private static string? Followed(string path)
    {
        var name = path.EndsWith(":", StringComparison.Ordinal) ? path + "\\" : path;
        using (var handle = CreateFile(name, 0, ShareAll, IntPtr.Zero, OpenExisting, OpenFolders, IntPtr.Zero))
        {
            if (handle.IsInvalid) return null;
            var real = new char[MaxLength];
            var length = GetFinalPathNameByHandle(handle, real, MaxLength, 0);
            return length > 0 && length < MaxLength ? new string(real, 0, (int)length) : null;
        }
    }

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern uint GetFinalPathNameByHandle(SafeFileHandle file, [Out] char[] path, uint size, uint flags);
}
