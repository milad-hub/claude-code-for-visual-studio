Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$A=[System.Windows.Automation.AutomationElement]; $T=[System.Windows.Automation.TreeScope]
$ids=(Get-Process msedgewebview2 -ErrorAction SilentlyContinue).Id
$out=@()
foreach($w in $A::RootElement.FindAll($T::Children,[System.Windows.Automation.Condition]::TrueCondition)){
  if($ids -notcontains $w.Current.ProcessId){continue}
  $c=New-Object System.Windows.Automation.PropertyCondition($A::ControlTypeProperty,[System.Windows.Automation.ControlType]::MenuItem)
  foreach($m in $w.FindAll($T::Descendants,$c)){ $out+=$m.Current.Name }
}
"MENU[" + ($out -join '|') + "]"
