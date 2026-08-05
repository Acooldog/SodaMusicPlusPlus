'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function isInside(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function assertManifestPaths(sodaRoot, pluginRoot, manifest) {
  for (const key of ['asarPath', 'backup', 'versionRoot']) {
    if (!manifest[key] || !isInside(sodaRoot, manifest[key])) {
      throw new Error(`Unsafe install manifest path: ${key}`);
    }
  }
  if (path.resolve(manifest.backup) !== path.resolve(`${manifest.asarPath}.qishui-backup`)) {
    throw new Error('Install manifest backup path does not match main.asar');
  }
  if (path.resolve(pluginRoot) !== path.join(path.resolve(sodaRoot), 'QiShuiMusicPlugins')) {
    throw new Error('Unexpected plugin installation path');
  }
}

function stopPluginProcesses(sodaRoot, pluginRoot) {
  const escapedSodaRoot = sodaRoot.replace(/'/g, "''");
  const escapedRoot = pluginRoot.replace(/'/g, "''");
  const callerPid = process.pid;
  const parentPid = process.ppid;
  const script = [
    `$sodaRoot = '${escapedSodaRoot}'`,
    `$pluginRoot = '${escapedRoot}'`,
    `$callerPid = ${callerPid}`,
    `$parentPid = ${parentPid}`,
    '$sodaPattern = "^" + [Regex]::Escape($sodaRoot)',
    '$processIds = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |',
    '  Where-Object {',
    '    ($_.ProcessId -ne $PID) -and ($_.ProcessId -ne $callerPid) -and ($_.ProcessId -ne $parentPid) -and',
    '    ((($_.Name -in @("SodaMusic.exe", "SodaMusicLauncher.exe")) -and $_.ExecutablePath -match $sodaPattern) -or',
    '     ($_.ExecutablePath -and $_.ExecutablePath -match [Regex]::Escape($pluginRoot)) -or',
    '     ($_.CommandLine -and $_.CommandLine -match [Regex]::Escape($pluginRoot)))',
    '  } |',
    '  Select-Object -ExpandProperty ProcessId)',
    '$processIds | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }',
    '$remaining = @()',
    'for ($attempt = 0; $attempt -lt 20; $attempt++) {',
    '  $remaining = @($processIds | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })',
    '  if ($remaining.Count -eq 0) { exit 0 }',
    '  Start-Sleep -Milliseconds 250',
    '}',
    'if ($remaining.Count -gt 0) { exit 1 }',
  ].join('\n');
  try {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } catch {
    // File restoration below reports a concrete error if a process still holds a lock.
  }
}

function removePluginShortcut() {
  const script = [
    '$desktop = [Environment]::GetFolderPath("Desktop")',
    '$shortcutPath = Join-Path $desktop "QiShuiMusicPlugins.lnk"',
    'Remove-Item -LiteralPath $shortcutPath -Force -ErrorAction SilentlyContinue',
  ].join('; ');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: 'ignore',
    windowsHide: true,
  });
}

function removePluginAssetsFrom(root) {
  if (!root || !fs.existsSync(root)) return 0;
  let removed = 0;
  for (const name of fs.readdirSync(root)) {
    if (!name.startsWith('soda-plugin-')) continue;
    fs.rmSync(path.join(root, name), { recursive: true, force: true });
    removed += 1;
  }
  return removed;
}

function cleanupPluginAssets(sodaRoot, manifestVersionRoot) {
  const roots = new Set([manifestVersionRoot]);
  for (const parent of [sodaRoot, path.join(sodaRoot, 'Packages')]) {
    if (!fs.existsSync(parent)) continue;
    for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory()) roots.add(path.join(parent, entry.name));
    }
  }
  let removed = 0;
  for (const root of roots) removed += removePluginAssetsFrom(root);
  return removed;
}

async function uninstall(sodaRoot) {
  const pluginRoot = path.join(sodaRoot, 'QiShuiMusicPlugins');
  const manifestPath = path.join(pluginRoot, 'install-manifest.json');
  if (!fs.existsSync(manifestPath)) throw new Error('Plugin install manifest was not found');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assertManifestPaths(sodaRoot, pluginRoot, manifest);
  if (!fs.existsSync(manifest.backup)) throw new Error('Original main.asar backup was not found');

  stopPluginProcesses(sodaRoot, pluginRoot);
  fs.copyFileSync(manifest.backup, manifest.asarPath);
  try {
    fs.rmSync(manifest.backup, { force: true });
  } finally {
    const removedAssets = cleanupPluginAssets(sodaRoot, manifest.versionRoot);
    console.log(`Removed plugin sidecar files: ${removedAssets}`);
  }
  if (manifest.shortcutName === 'QiShuiMusicPlugins.lnk') removePluginShortcut();
  console.log(`Uninstalled from: ${sodaRoot}`);
}

const sodaRoot = process.argv[3];
if (!sodaRoot) throw new Error('Missing Soda Music installation path');
uninstall(path.resolve(sodaRoot)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
