using System;
using System.Collections.Generic;
using System.Windows.Input;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.OLE.Interop;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace ClaudeCode.VisualStudio;

internal static class ShortcutRouter
{
    private const uint KeyDown = 0x100;
    private const uint SystemKeyDown = 0x104;
    private static readonly HashSet<Key> EditingKeys = new HashSet<Key>
    {
        Key.A, Key.C, Key.V, Key.X, Key.Y, Key.Z, Key.Back, Key.Delete, Key.Enter,
        Key.Left, Key.Right, Key.Up, Key.Down, Key.Home, Key.End, Key.PageUp, Key.PageDown,
    };
    private static readonly HashSet<Key> TextSizeKeys = new HashSet<Key> { Key.OemPlus, Key.OemMinus, Key.Add, Key.Subtract, Key.D0, Key.NumPad0 };
    private static bool inChord;

    public static void Offer(object sender, KeyEventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var key = e.Key == Key.System ? e.SystemKey : e.Key;
        if (e.IsRepeat || !BelongsToVisualStudio(key, Keyboard.Modifiers)) return;
        if (!(Package.GetGlobalService(typeof(SVsFilterKeys)) is IVsFilterKeys2 shell)) return;
        var message = new MSG { message = e.Key == Key.System ? SystemKeyDown : KeyDown, wParam = (IntPtr)KeyInterop.VirtualKeyFromKey(key) };
        var result = shell.TranslateAcceleratorEx(
            new[] { message },
            (uint)__VSTRANSACCELEXFLAGS.VSTAEXF_UseGlobalKBScope,
            0,
            null,
            out _,
            out _,
            out var translated,
            out var startsChord
        );
        inChord = result == VSConstants.S_OK && startsChord != 0;
        e.Handled = result == VSConstants.S_OK && (translated != 0 || inChord);
    }

    private static bool BelongsToVisualStudio(Key key, ModifierKeys modifiers)
    {
        if (key >= Key.LeftShift && key <= Key.RightAlt) return false;
        if (inChord || (key >= Key.F1 && key <= Key.F24)) return true;
        if (TextSizeKeys.Contains(key) && (modifiers & ~ModifierKeys.Shift) == ModifierKeys.Control) return false;
        if (key == Key.F && modifiers == ModifierKeys.Control || key == Key.T && modifiers == (ModifierKeys.Control | ModifierKeys.Shift)) return false;
        return (modifiers & (ModifierKeys.Control | ModifierKeys.Alt)) != 0 && !EditingKeys.Contains(key);
    }
}
