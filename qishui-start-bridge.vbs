Option Explicit

Dim shell, node, bridge, sodaRoot
Set shell = CreateObject("WScript.Shell")

node = "C:\Program Files\nodejs\node.exe"
bridge = "D:\A_python\QISHUI\src\bridge\entry.js"
sodaRoot = "M:\Soda Music"

shell.Environment("Process")("QISHUI_SODA_ROOT") = sodaRoot
If CreateObject("Scripting.FileSystemObject").FileExists(node) Then
  shell.Run """" & node & """ """ & bridge & """", 0, False
End If
