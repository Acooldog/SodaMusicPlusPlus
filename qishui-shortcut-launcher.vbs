Option Explicit

Dim shell, fso, node, bridge, launcher, sodaRoot, scriptRoot, devtoolsSwitch, appPathSwitch
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptRoot = fso.GetParentFolderName(WScript.ScriptFullName)
node = fso.BuildPath(scriptRoot, "tools\node.exe")
If Not fso.FileExists(node) Then node = "C:\Program Files\nodejs\node.exe"
bridge = fso.BuildPath(scriptRoot, "bridge\entry.js")
sodaRoot = ResolveSodaRoot(fso, scriptRoot)
launcher = fso.BuildPath(sodaRoot, "SodaMusicLauncher.exe")
devtoolsSwitch = "--dangerously-enable-top-secret-devtool"
appPathSwitch = "--app-path=""" & ResolveAppPath(fso, sodaRoot) & """"

shell.Environment("Process")("QISHUI_SODA_ROOT") = sodaRoot
shell.Environment("Process")("QISHUI_PLUGIN_ROOT") = scriptRoot
If fso.FileExists(node) And fso.FileExists(bridge) Then
  shell.Run """" & node & """ """ & bridge & """", 0, False
End If
shell.CurrentDirectory = sodaRoot
If fso.FileExists(launcher) Then shell.Run """" & launcher & """ " & devtoolsSwitch & " " & appPathSwitch, 1, False

Function ResolveSodaRoot(fileSystem, root)
  Dim parentRoot, installedRoot
  parentRoot = fileSystem.GetParentFolderName(root)
  If fileSystem.FileExists(fileSystem.BuildPath(parentRoot, "SodaMusicLauncher.exe")) Then
    ResolveSodaRoot = parentRoot
    Exit Function
  End If
  installedRoot = "M:\Soda Music"
  If fileSystem.FileExists(fileSystem.BuildPath(installedRoot, "SodaMusicLauncher.exe")) Then
    ResolveSodaRoot = installedRoot
    Exit Function
  End If
  ResolveSodaRoot = parentRoot
End Function

Function ResolveAppPath(fileSystem, root)
  Dim folder, configPath, content, matcher, matches, currentPath, candidate, configFile
  Set matcher = New RegExp
  matcher.Pattern = """cur_path""\s*:\s*""([^""]+)"""
  matcher.IgnoreCase = True
  matcher.Global = False
  For Each folder In fileSystem.GetFolder(root).SubFolders
    configPath = fileSystem.BuildPath(folder.Path, "launcher_config.json")
    If fileSystem.FileExists(configPath) Then
      Set configFile = fileSystem.OpenTextFile(configPath, 1)
      content = configFile.ReadAll
      configFile.Close
      Set matches = matcher.Execute(content)
      If matches.Count > 0 Then
        currentPath = matches(0).SubMatches(0)
        If LCase(currentPath) = LCase(folder.Name) Then
          candidate = fileSystem.BuildPath(folder.Path, "resources\app.asar")
          If fileSystem.FileExists(candidate) Then
            ResolveAppPath = candidate
            Exit Function
          End If
        End If
      End If
    End If
  Next
  ResolveAppPath = fileSystem.BuildPath(root, "resources\app.asar")
End Function
