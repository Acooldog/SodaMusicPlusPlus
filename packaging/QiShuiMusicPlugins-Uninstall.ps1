Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = '选择汽水音乐安装目录'
$dialog.ShowNewFolderButton = $false
if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { exit 0 }
$node = Join-Path $PSScriptRoot 'tools\node.exe'
& $node (Join-Path $PSScriptRoot 'uninstall-helper.cjs') --uninstall $dialog.SelectedPath
if ($LASTEXITCODE -ne 0) { Read-Host '卸载失败，按回车退出' }
