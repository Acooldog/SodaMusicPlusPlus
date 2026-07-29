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
  const script = [
    `$sodaRoot = '${escapedSodaRoot}'`,
    `$pluginRoot = '${escapedRoot}'`,
    '$bridgePattern = [Regex]::Escape($pluginRoot) + ".*bridge[\\\\/]entry\\.js"',
    '$sodaPattern = "^" + [Regex]::Escape($sodaRoot)',
    'Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |',
    '  Where-Object {',
    '    ($_.CommandLine -and $_.CommandLine -match $bridgePattern) -or',
    '    (($_.Name -in @("SodaMusic.exe", "SodaMusicLauncher.exe")) -and $_.ExecutablePath -match $sodaPattern)',
    '  } |',
    '  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }',
  ].join(' ');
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

async function uninstall(sodaRoot) {
  const pluginRoot = path.join(sodaRoot, 'QiShuiMusicPlugins');
  const manifestPath = path.join(pluginRoot, 'install-manifest.json');
  if (!fs.existsSync(manifestPath)) throw new Error('Plugin install manifest was not found');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assertManifestPaths(sodaRoot, pluginRoot, manifest);
  if (!fs.existsSync(manifest.backup)) throw new Error('Original main.asar backup was not found');

  stopPluginProcesses(sodaRoot, pluginRoot);
  fs.copyFileSync(manifest.backup, manifest.asarPath);
  fs.rmSync(manifest.backup, { force: true });
  if (fs.existsSync(manifest.versionRoot)) {
    for (const name of fs.readdirSync(manifest.versionRoot).filter(value => value.startsWith('soda-plugin-'))) {
      fs.rmSync(path.join(manifest.versionRoot, name), { force: true });
    }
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
