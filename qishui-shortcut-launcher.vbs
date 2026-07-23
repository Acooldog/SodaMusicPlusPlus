Option Explicit

Dim shell, node, bridge, launcher, sodaRoot
Set shell = CreateObject("WScript.Shell")

node = "C:\Program Files\nodejs\node.exe"
bridge = "D:\A_python\QISHUI\qishui-local-bridge.js"
launcher = "M:\Soda Music\SodaMusicLauncher.exe"
sodaRoot = "M:\Soda Music"

shell.Environment("Process")("QISHUI_SODA_ROOT") = sodaRoot
If CreateObject("Scripting.FileSystemObject").FileExists(node) Then
  shell.Run """" & node & """ """ & bridge & """", 0, False
End If
shell.CurrentDirectory = sodaRoot
shell.Run """" & launcher & """", 1, False
