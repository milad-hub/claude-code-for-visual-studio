param([string]$Files)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
public static class Hand
{
    delegate bool Visit(IntPtr window, IntPtr state);
    [StructLayout(LayoutKind.Sequential)] struct Box { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct Spot { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct Input { public int Size, Flags; public IntPtr Active, Focus, Capture, Menu, Move, Caret; public Box At; }
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Visit visit, IntPtr state);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Box box);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Spot spot);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, int how);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(int thread, ref Input input);
    [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr window, int message, IntPtr first, IntPtr second);
    [DllImport("kernel32.dll")] static extern int GetCurrentThreadId();
    const int Restore = 9, KeepSizeOrderAndFocus = 0x15, MouseMove = 0x200, Steps = 12;
    static IntPtr Page(IntPtr main)
    {
        var found = IntPtr.Zero;
        EnumChildWindows(main, (window, state) =>
        {
            var name = new StringBuilder(200);
            GetClassNameW(window, name, name.Capacity);
            if (IsWindowVisible(window) && name.ToString() == "Chrome_RenderWidgetHostHWND") found = window;
            return found == IntPtr.Zero;
        }, IntPtr.Zero);
        if (found == IntPtr.Zero) throw new InvalidOperationException("No chat is visible.");
        return found;
    }
    public static void PutPageUnderPointer(IntPtr main)
    {
        Spot pointer;
        Box page, all;
        GetCursorPos(out pointer);
        ShowWindow(main, Restore);
        Thread.Sleep(300);
        GetWindowRect(Page(main), out page);
        GetWindowRect(main, out all);
        SetWindowPos(main, IntPtr.Zero, all.Left + pointer.X - page.Left - 40, all.Top + pointer.Y - page.Top - 15, 0, 0, KeepSizeOrderAndFocus);
        Thread.Sleep(400);
    }
    public static string Drag(object data)
    {
        var form = new Form { ShowInTaskbar = false, Opacity = 0, Width = 1, Height = 1, StartPosition = FormStartPosition.Manual, Left = -3000 };
        form.Show();
        var thread = GetCurrentThreadId();
        var done = false;
        new Thread(() =>
        {
            for (var step = 0; step < 200 && !done; step++)
            {
                Thread.Sleep(50);
                var input = new Input { Size = Marshal.SizeOf(typeof(Input)) };
                GetGUIThreadInfo(thread, ref input);
                if (input.Capture != IntPtr.Zero) PostMessageW(input.Capture, MouseMove, (IntPtr)1, (IntPtr)(step % 2));
            }
            if (!done) Environment.Exit(3);
        }) { IsBackground = true }.Start();
        var asked = 0;
        form.QueryContinueDrag += (sender, args) => args.Action = ++asked > Steps ? DragAction.Drop : DragAction.Continue;
        var effect = form.DoDragDrop(data, DragDropEffects.Copy | DragDropEffects.Move | DragDropEffects.Link);
        done = true;
        form.Close();
        return effect.ToString();
    }
}
'@
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))
[Hand]::PutPageUnderPointer($studio.MainWindowHandle)
$data = [Windows.Forms.DataObject]::new()
if ($Files) {
    $list = [Collections.Specialized.StringCollection]::new()
    $list.AddRange($Files -split '\|')
    $data.SetFileDropList($list)
}
else { $data.SetData('CF_VSREFPROJECTITEMS', $false, [IO.MemoryStream]::new([byte[]](1..40))) }
[Hand]::Drag($data)
