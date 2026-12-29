using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Input;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.OLE.Interop;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace ClaudeCode.VisualStudio;

internal sealed class ShortcutRouter : FrameworkElement
{
    private const uint KeyPressed = 0x100;
    private const uint SystemKeyPressed = 0x104;
    private static readonly HashSet<Key> EditingKeys = new HashSet<Key>
    {
        Key.A, Key.C, Key.V, Key.X, Key.Y, Key.Z, Key.Back, Key.Delete, Key.Enter,
        Key.Left, Key.Right, Key.Up, Key.Down, Key.Home, Key.End, Key.PageUp, Key.PageDown,
    };
    private static readonly HashSet<Key> TextSizeKeys = new HashSet<Key> { Key.OemPlus, Key.OemMinus, Key.Add, Key.Subtract, Key.D0, Key.NumPad0 };
    private UIElement? page;
    private Key first;

    public ShortcutRouter()
    {
        Focusable = true;
        FocusVisualStyle = null;
        KeyboardNavigation.SetIsTabStop(this, false);
    }

    public void Offer(object sender, KeyEventArgs e)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var key = e.Key == Key.System ? e.SystemKey : e.Key;
        if (e.IsRepeat || !BelongsToVisualStudio(key, Keyboard.Modifiers)) return;
        if (!(Package.GetGlobalService(typeof(SVsFilterKeys)) is IVsFilterKeys2 shell)) return;
        var message = new MSG { message = e.Key == Key.System ? SystemKeyPressed : KeyPressed, wParam = (IntPtr)KeyInterop.VirtualKeyFromKey(key) };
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
        e.Handled = startsChord != 0 || (result == VSConstants.S_OK && translated != 0);
        if (startsChord == 0) return;
        page = (UIElement)sender;
        first = key;
        Focus();
    }

    protected override void OnKeyUp(KeyEventArgs e)
    {
        base.OnKeyUp(e);
        var key = e.Key == Key.System ? e.SystemKey : e.Key;
        if (IsModifier(key)) return;
        if (key != first) page?.Focus();
        first = Key.None;
    }

    private static bool IsModifier(Key key) => key >= Key.LeftShift && key <= Key.RightAlt;

    private static bool BelongsToVisualStudio(Key key, ModifierKeys modifiers)
    {
        if (IsModifier(key)) return false;
        if (key >= Key.F1 && key <= Key.F24) return true;
        if (TextSizeKeys.Contains(key) && (modifiers & ~ModifierKeys.Shift) == ModifierKeys.Control) return false;
        if (key == Key.F && modifiers == ModifierKeys.Control || key == Key.T && modifiers == (ModifierKeys.Control | ModifierKeys.Shift)) return false;
        return (modifiers & (ModifierKeys.Control | ModifierKeys.Alt)) != 0 && !EditingKeys.Contains(key);
    }
}
