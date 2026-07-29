param(
  [Parameter(Position = 0)]
  [string]$SodaRoot
)

if ([string]::IsNullOrWhiteSpace($SodaRoot)) {
  Add-Type -AssemblyName System.Windows.Forms
  $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
  $dialog.Description = 'Select the Soda Music installation root'
  $dialog.ShowNewFolderButton = $false
  if ($dialog.ShowDialog() -ne [System.Windows.Forms.DialogResult]::OK) { exit 0 }
  $SodaRoot = $dialog.SelectedPath
} else {
  $SodaRoot = (Resolve-Path -LiteralPath $SodaRoot -ErrorAction Stop).Path
}

$node = Join-Path $PSScriptRoot 'tools\node.exe'
& $node (Join-Path $PSScriptRoot 'install-helper.cjs') --install $SodaRoot
if ($LASTEXITCODE -ne 0) {
  Write-Error 'Installation failed. Select the Soda Music root containing SodaMusicLauncher.exe.'
  exit $LASTEXITCODE
}
