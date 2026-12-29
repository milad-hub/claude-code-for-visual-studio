param([switch]$Listen)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System;
using System.Linq;
using System.Windows.Automation;
public static class ScreenReader
{
    static readonly object Gate = new object();
    static void Say(string kind, object sender)
    {
        try
        {
            var element = (AutomationElement)sender;
            var inside = element.FindAll(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text));
            var texts = kind == "live" ? inside.Cast<AutomationElement>().Select(text => text.Current.Name) : new string[0];
            var line = kind + " " + element.Current.LocalizedControlType + ": " + element.Current.Name + " " + string.Join(" ", texts.ToArray());
            lock (Gate) Console.WriteLine(line.Replace("\r", " ").Replace("\n", " "));
        }
        catch (ElementNotAvailableException) { }
    }
    public static void Listen(AutomationElement window)
    {
        Automation.AddAutomationFocusChangedEventHandler((sender, e) => Say("focus", sender));
        Automation.AddAutomationEventHandler(AutomationElementIdentifiers.LiveRegionChangedEvent, window, TreeScope.Subtree, (sender, e) => Say("live", sender));
    }
}
'@
$studio = Get-Process -Id ([int](Get-Content (Join-Path $PSScriptRoot '..\..\tmp\test-vs.pid')))
$window = [Windows.Automation.AutomationElement]::FromHandle($studio.MainWindowHandle)
if ($Listen) {
    [ScreenReader]::Listen($window)
    'listening'
    while (-not $studio.WaitForExit(500)) { }
    [Environment]::Exit(0)
}
$document = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::Document)
$page = $window.FindAll('Descendants', $document) | Where-Object { $_.Current.Name -eq 'Claude Code' } | Select-Object -First 1
if (-not $page) { throw 'A screen reader does not find the chat.' }
foreach ($element in $page.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition)) {
    $level = $element.GetCurrentPropertyValue([Windows.Automation.AutomationElementIdentifiers]::HeadingLevelProperty)
    if ($level -and "$level" -ne 'None') { "heading: $($element.Current.Name)" }
    elseif ($element.Current.IsKeyboardFocusable) { "$($element.Current.LocalizedControlType): $($element.Current.Name)" }
}
