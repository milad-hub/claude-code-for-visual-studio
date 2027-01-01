using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using EnvDTE;
using Microsoft.VisualStudio;
using Microsoft.VisualStudio.Shell;
using Microsoft.VisualStudio.Shell.Interop;

namespace ClaudeCode.VisualStudio;

internal static class SolutionItems
{
    private const string SolutionFolder = "{66A26720-8FB5-11D2-AA7E-00C04F688DDE}";

    public static IReadOnlyList<string> Selected()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        var paths = new List<string>();
        if (!(Package.GetGlobalService(typeof(DTE)) is DTE studio)) return paths;
        foreach (SelectedItem item in studio.SelectedItems)
            if (item.ProjectItem != null) Add(item.ProjectItem, paths);
            else if (item.Project != null) Add(item.Project, paths);
        if (paths.Count == 0) AddFromFolderView(paths);
        return paths.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    }

    public static IReadOnlyList<string> Dragged()
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return
            Package.GetGlobalService(typeof(SVsShellMonitorSelection)) is IVsMonitorSelection monitor
            && ErrorHandler.Succeeded(monitor.GetCurrentElementValue((uint)VSConstants.VSSELELEMID.SEID_WindowFrame, out var value))
            && value is IVsWindowFrame frame
            && ErrorHandler.Succeeded(frame.GetGuidProperty((int)__VSFPROPID.VSFPROPID_GuidPersistenceSlot, out var slot))
            && slot == VSConstants.StandardToolWindows.SolutionExplorer
            ? Selected()
            : Array.Empty<string>();
    }

    private static void AddFromFolderView(List<string> paths)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (!(Package.GetGlobalService(typeof(SVsShellMonitorSelection)) is IVsMonitorSelection monitor)) return;
        if (ErrorHandler.Failed(monitor.GetCurrentSelection(out var owner, out var id, out var several, out var container))) return;
        try
        {
            if (several != null) Add(several, paths);
            else if (owner != IntPtr.Zero) Add(Marshal.GetObjectForIUnknown(owner) as IVsHierarchy, id, paths);
        }
        finally
        {
            if (owner != IntPtr.Zero) Marshal.Release(owner);
            if (container != IntPtr.Zero) Marshal.Release(container);
        }
    }

    private static void Add(IVsMultiItemSelect several, List<string> paths)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (ErrorHandler.Failed(several.GetSelectionInfo(out var count, out _))) return;
        var items = new VSITEMSELECTION[count];
        if (ErrorHandler.Failed(several.GetSelectedItems(0, count, items))) return;
        foreach (var item in items) Add(item.pHier, item.itemid, paths);
    }

    private static void Add(IVsHierarchy? hierarchy, uint id, List<string> paths)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (hierarchy != null && ErrorHandler.Succeeded(hierarchy.GetCanonicalName(id, out var name)) && OnDisk(() => name) is { } path) paths.Add(path);
    }

    private static void Add(Project project, List<string> paths)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (project.Kind == SolutionFolder) Add(project.ProjectItems, paths);
        else if (OnDisk(() => FullName(project)) is { } file) paths.Add(Directory.Exists(file) ? file : Path.GetDirectoryName(file)!);
    }

    private static void Add(ProjectItem item, List<string> paths)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (OnDisk(() => FileName(item)) is { } path) paths.Add(path);
        else if (item.SubProject is { } project) Add(project, paths);
        else Add(item.ProjectItems, paths);
    }

    private static void Add(ProjectItems? items, List<string> paths)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        if (items == null) return;
        foreach (ProjectItem item in items) Add(item, paths);
    }

    private static string? FullName(Project project)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return project.FullName;
    }

    private static string? FileName(ProjectItem item)
    {
        ThreadHelper.ThrowIfNotOnUIThread();
        return item.FileNames[1];
    }

    private static string? OnDisk(Func<string?> read)
    {
        try
        {
            var path = read()?.TrimEnd('\\');
            return File.Exists(path) || Directory.Exists(path) ? Path.GetFullPath(path) : null;
        }
        catch (Exception error) when (error is COMException or NotImplementedException or ArgumentException)
        {
            return null;
        }
    }
}
