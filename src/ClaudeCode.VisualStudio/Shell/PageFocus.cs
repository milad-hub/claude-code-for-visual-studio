using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using System.Windows.Interop;

namespace ClaudeCode.VisualStudio;

internal static class PageFocus
{
    private static bool leaving;

    static PageFocus()
    {
        var changed = new KeyboardFocusChangedEventHandler(Changed);
        EventManager.RegisterClassHandler(typeof(UIElement), Keyboard.GotKeyboardFocusEvent, changed, true);
    }

    public static event Action<UIElement>? Moved;

    public static void Enter(HwndHost page)
    {
        page.Focus();
        if (!HasFocus(page)) page.Focus();
    }

    public static void Leave(HwndHost page, UIElement next)
    {
        if (leaving || InputManager.Current.IsInMenuMode || !HasFocus(page)) return;
        if (!(PresentationSource.FromVisual(page) is HwndSource window) || PresentationSource.FromVisual(next) == window) return;
        leaving = true;
        try
        {
            SetFocus(window.Handle);
            if (Keyboard.FocusedElement != next) next.Focus();
        }
        finally
        {
            leaving = false;
        }
    }

    private static bool HasFocus(HwndHost page) => IsChild(page.Handle, GetFocus());

    private static void Changed(object sender, KeyboardFocusChangedEventArgs e)
    {
        if (sender == e.NewFocus) Moved?.Invoke((UIElement)sender);
    }

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("user32.dll")]
    private static extern IntPtr GetFocus();

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("user32.dll")]
    private static extern IntPtr SetFocus(IntPtr window);

    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsChild(IntPtr parent, IntPtr window);
}
