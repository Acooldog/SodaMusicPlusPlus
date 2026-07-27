Option Explicit

Dim shell, fso, node, bridge, launcher, sodaRoot, scriptRoot, devtoolsSwitch
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptRoot = fso.GetParentFolderName(WScript.ScriptFullName)
node = fso.BuildPath(scriptRoot, "tools\node.exe")
If Not fso.FileExists(node) Then node = "C:\Program Files\nodejs\node.exe"
bridge = fso.BuildPath(scriptRoot, "bridge\entry.js")
sodaRoot = fso.GetParentFolderName(scriptRoot)
launcher = fso.BuildPath(sodaRoot, "SodaMusicLauncher.exe")
devtoolsSwitch = "--dangerously-enable-top-secret-devtool"

shell.Environment("Process")("QISHUI_SODA_ROOT") = sodaRoot
shell.Environment("Process")("QISHUI_PLUGIN_ROOT") = scriptRoot
If fso.FileExists(node) And fso.FileExists(bridge) Then
  shell.Run """" & node & """ """ & bridge & """", 0, False
End If
shell.CurrentDirectory = sodaRoot
If fso.FileExists(launcher) Then shell.Run """" & launcher & """ " & devtoolsSwitch, 1, False
