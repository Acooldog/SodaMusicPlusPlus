Option Explicit

Dim shell, fso, node, bridge, sodaRoot, scriptRoot
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptRoot = fso.GetParentFolderName(WScript.ScriptFullName)
node = fso.BuildPath(scriptRoot, "tools\node.exe")
If Not fso.FileExists(node) Then node = "C:\Program Files\nodejs\node.exe"
bridge = fso.BuildPath(scriptRoot, "bridge\entry.js")
sodaRoot = fso.GetParentFolderName(scriptRoot)

shell.Environment("Process")("QISHUI_SODA_ROOT") = sodaRoot
shell.Environment("Process")("QISHUI_PLUGIN_ROOT") = scriptRoot
If fso.FileExists(node) And fso.FileExists(bridge) Then
  shell.Run """" & node & """ """ & bridge & """", 0, False
End If
