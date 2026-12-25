param([Parameter(Mandatory)][ValidateSet('hide', 'show')][string]$Rows)
$assemblies = 'D:\Microsoft Visual Studio\18\Community\Common7\IDE\PublicAssemblies'
$used = 'envdte.dll', 'envdte80.dll', 'Microsoft.VisualStudio.Interop.dll' | ForEach-Object { Join-Path $assemblies $_ }
$used | ForEach-Object { Add-Type -Path $_ }
$source = @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using EnvDTE80;
public static class RunningVisualStudio
{
    [DllImport("ole32.dll")] static extern int GetRunningObjectTable(int reserved, out IRunningObjectTable table);
    [DllImport("ole32.dll")] static extern int CreateBindCtx(int reserved, out IBindCtx context);
    public static object Find(int process)
    {
        IRunningObjectTable table; IBindCtx context; IEnumMoniker all;
        GetRunningObjectTable(0, out table); CreateBindCtx(0, out context); table.EnumRunning(out all);
        var one = new IMoniker[1];
        while (all.Next(1, one, IntPtr.Zero) == 0)
        {
            string name; one[0].GetDisplayName(context, null, out name);
            object found;
            if (name.StartsWith("!VisualStudio.DTE.") && name.EndsWith(":" + process) && table.GetObject(one[0], out found) == 0) return found;
        }
        return null;
    }
    public static string Filter(int process, bool show)
    {
        var studio = (DTE2)Find(process);
        var list = studio.ToolWindows.ErrorList;
        list.ShowErrors = list.ShowWarnings = show;
        if (!show) list.Parent.Close();
        return "rows in the list: " + list.ErrorItems.Count;
    }
}
'@
Add-Type -TypeDefinition $source -ReferencedAssemblies $used
$id = [int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid'))
[RunningVisualStudio]::Filter($id, $Rows -eq 'show')
