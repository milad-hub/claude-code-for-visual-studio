param([Parameter(Mandatory)][string]$Color)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class Seen
{
    [StructLayout(LayoutKind.Sequential)] struct Area { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window, IntPtr target, int flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Area area);
    public static double Percent(IntPtr window, Color wanted)
    {
        Area area; GetWindowRect(window, out area);
        using (var picture = new Bitmap(area.Right - area.Left, area.Bottom - area.Top))
        {
            using (var graphics = Graphics.FromImage(picture))
            {
                var target = graphics.GetHdc();
                PrintWindow(window, target, 2);
                graphics.ReleaseHdc(target);
            }
            int found = 0, all = 0;
            for (var x = 0; x < picture.Width; x += 4)
                for (var y = 0; y < picture.Height; y += 4)
                {
                    var here = picture.GetPixel(x, y);
                    all++;
                    if (Math.Abs(here.R - wanted.R) + Math.Abs(here.G - wanted.G) + Math.Abs(here.B - wanted.B) < 12) found++;
                }
            return Math.Round(100.0 * found / all, 1);
        }
    }
}
'@
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))
[Seen]::Percent($studio.MainWindowHandle, [Drawing.ColorTranslator]::FromHtml($Color)).ToString([Globalization.CultureInfo]::InvariantCulture)
