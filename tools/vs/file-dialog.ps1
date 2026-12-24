param([int]$Id,[string]$Path)
Add-Type @'
using System;using System.Collections.Generic;using System.Runtime.InteropServices;using System.Text;
public static class D{public delegate bool P(IntPtr h,IntPtr l);
[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern bool EnumChildWindows(IntPtr h,P p,IntPtr l);
[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out int p);[DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetClassName(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]public static extern IntPtr GetParent(IntPtr h);[DllImport("user32.dll")]public static extern int GetDlgCtrlID(IntPtr h);[DllImport("user32.dll")]public static extern bool IsWindow(IntPtr h);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr SendMessage(IntPtr h,int m,IntPtr w,string l);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr SendMessage(IntPtr h,int m,IntPtr w,StringBuilder l);[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,int m,IntPtr w,IntPtr l);
public static string C(IntPtr h){var s=new StringBuilder(200);GetClassName(h,s,200);return s.ToString();}
public static string T(IntPtr h){var s=new StringBuilder(500);SendMessage(h,13,(IntPtr)500,s);return s.ToString();}
public static IntPtr Dialog(int pid){IntPtr r=IntPtr.Zero;EnumWindows((h,l)=>{int p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)&&C(h)=="#32770"){r=h;return false;}return true;},IntPtr.Zero);return r;}
public static List<IntPtr> Kids(IntPtr h){var a=new List<IntPtr>();EnumChildWindows(h,(c,l)=>{a.Add(c);return true;},IntPtr.Zero);return a;}}
'@
$d=[IntPtr]::Zero; for($i=0;$i -lt 40 -and $d -eq 0;$i++){ $d=[D]::Dialog($Id); if($d -eq 0){Start-Sleep -Milliseconds 200} }
if($d -eq 0){'no dialog'; exit 1}
Start-Sleep -Milliseconds 700; "dialog: $([D]::T($d))"
$e=[D]::Kids($d) | Where-Object { [D]::C($_) -eq 'Edit' -and [D]::C([D]::GetParent($_)) -eq 'ComboBox' } | Select-Object -First 1
if(-not $e){ 'no edit'; [D]::Kids($d) | ForEach-Object { "$([D]::C($_)) $([D]::GetDlgCtrlID($_)) $([D]::T($_))" }; exit 1 }
"suggested: $([D]::T($e))"; [void][D]::SendMessage($e,12,[IntPtr]::Zero,$Path); Start-Sleep -Milliseconds 300
[void][D]::PostMessage($d,0x111,[IntPtr]1,[IntPtr]::Zero); for($i=0;$i -lt 15 -and [D]::IsWindow($d);$i++){Start-Sleep -Milliseconds 200}
if([D]::IsWindow($d)){'still open'; exit 1}; 'closed'
