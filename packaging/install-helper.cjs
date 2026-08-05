'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const asar = require(path.join(__dirname, 'tools', 'node_modules', '@electron', 'asar', 'lib', 'asar.js'));

function choosePackageAsar(root) {
  const configPath = path.join(root, 'Packages', 'config.json');
  if (!fs.existsSync(configPath)) return undefined;
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const latestVersion = String(config.latestVersion || '').trim();
    const candidate = path.join(root, 'Packages', latestVersion, 'main.asar');
    return latestVersion && fs.existsSync(candidate) ? candidate : undefined;
  } catch {
    return undefined;
  }
}

function chooseLauncherAsar(root) {
  const versionRoots = fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(root, entry.name));
  for (const versionRoot of versionRoots) {
    const configPath = path.join(versionRoot, 'launcher_config.json');
    if (!fs.existsSync(configPath)) continue;
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (path.basename(versionRoot) !== String(config.cur_path || '').trim()) continue;
      const candidate = path.join(versionRoot, 'resources', 'main.asar');
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      continue;
    }
  }
  return undefined;
}

function chooseAsar(root) {
  const preferred = choosePackageAsar(root) || chooseLauncherAsar(root);
  if (preferred) return preferred;
  const candidates = [];
  const packages = path.join(root, 'Packages');
  if (fs.existsSync(packages)) {
    for (const name of fs.readdirSync(packages)) {
      const candidate = path.join(packages, name, 'main.asar');
      if (fs.existsSync(candidate)) candidates.push(candidate);
    }
  }
  const appAsar = path.join(root, 'resources', 'app.asar');
  if (fs.existsSync(appAsar)) candidates.push(appAsar);
  return candidates.sort((left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs)[0];
}

function packageRoot(asarPath) {
  return path.basename(path.dirname(asarPath)) === 'resources'
    ? path.dirname(path.dirname(asarPath))
    : path.dirname(asarPath);
}

function resolveActiveShellRoot(root) {
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const versionRoot = path.join(root, entry.name);
    const configPath = path.join(versionRoot, 'launcher_config.json');
    if (!fs.existsSync(configPath)) continue;
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (entry.name === String(config.cur_path || '').trim()) return versionRoot;
    } catch {
      continue;
    }
  }
  return packageRoot(chooseAsar(root));
}

function powershellLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function injectPluginIntoMainHtml(root) {
  const mainHtmlPath = path.join(root, 'main.html');
  if (!fs.existsSync(mainHtmlPath)) throw new Error('Soda Music main.html was not found');
  let mainHtml = fs.readFileSync(mainHtmlPath, 'utf8');
  const tags = [];
  if (!mainHtml.includes('soda-plugin-poc.css')) {
    tags.push('    <link rel="stylesheet" href="./assets/soda-plugin-poc.css">');
  }
  if (!mainHtml.includes('soda-plugin-poc.js')) {
    tags.push('    <script src="./assets/soda-plugin-poc.js"></script>');
  }
  if (!tags.length) return;
  if (!mainHtml.includes('</head>')) throw new Error('Soda Music main.html has no </head> marker');
  mainHtml = mainHtml.replace('</head>', `${tags.join('\n')}\n  </head>`);
  fs.writeFileSync(mainHtmlPath, mainHtml, 'utf8');
}

function stopSodaProcesses(sodaRoot, pluginRoot) {
  const escapedRoot = sodaRoot.replace(/'/g, "''");
  const escapedPluginRoot = pluginRoot.replace(/'/g, "''");
  const callerPid = process.pid;
  const parentPid = process.ppid;
  const script = [
    `$sodaRoot = '${escapedRoot}'`,
    `$pluginRoot = '${escapedPluginRoot}'`,
    `$callerPid = ${callerPid}`,
    `$parentPid = ${parentPid}`,
    '$sodaPattern = "^" + [Regex]::Escape($sodaRoot)',
    '$pluginPattern = [Regex]::Escape($pluginRoot)',
    '$processIds = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |',
    '  Where-Object {',
    '    ($_.ProcessId -ne $PID) -and ($_.ProcessId -ne $callerPid) -and ($_.ProcessId -ne $parentPid) -and',
    '    ((($_.Name -in @("SodaMusic.exe", "SodaMusicLauncher.exe")) -and $_.ExecutablePath -match $sodaPattern) -or',
    '     ($_.ExecutablePath -and $_.ExecutablePath -match $pluginPattern) -or',
    '     ($_.CommandLine -and $_.CommandLine -match $pluginPattern))',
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
    // Repacking reports a concrete error if a client process still holds main.asar.
  }
}

async function replacePath(source, target) {
  let lastError;
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      fs.rmSync(target, { recursive: true, force: true });
      fs.cpSync(source, target, { recursive: true, force: true });
      return;
    } catch (error) {
      lastError = error;
      if (!['EACCES', 'EBUSY', 'EPIPE', 'EPERM', 'ENOTEMPTY'].includes(error.code) || attempt === 20) {
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  throw lastError;
}

function createPluginShortcut(pluginRoot, sodaRoot) {
  const shortcutName = 'QiShuiMusicPlugins.lnk';
  const scriptPath = path.join(pluginRoot, 'qishui-shortcut-launcher.vbs');
  const launcherPath = path.join(sodaRoot, 'SodaMusicLauncher.exe');
  const script = [
    '$desktop = [Environment]::GetFolderPath("Desktop")',
    `$shortcutPath = Join-Path $desktop ${powershellLiteral(shortcutName)}`,
    '$shell = New-Object -ComObject WScript.Shell',
    '$shortcut = $shell.CreateShortcut($shortcutPath)',
    '$shortcut.TargetPath = Join-Path $env:SystemRoot "System32\\wscript.exe"',
    `$shortcut.Arguments = '"' + ${powershellLiteral(scriptPath)} + '"'`,
    `$shortcut.WorkingDirectory = ${powershellLiteral(sodaRoot)}`,
    `$shortcut.IconLocation = ${powershellLiteral(`${launcherPath},0`)}`,
    '$shortcut.Save()',
  ].join('; ');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    stdio: 'ignore',
    windowsHide: true,
  });
}

async function install(sodaRoot) {
  const pluginRoot = path.join(sodaRoot, 'QiShuiMusicPlugins');
  const launcherPath = path.join(sodaRoot, 'SodaMusicLauncher.exe');
  if (!fs.existsSync(launcherPath)) {
    throw new Error('The selected folder does not contain SodaMusicLauncher.exe');
  }
  stopSodaProcesses(sodaRoot, pluginRoot);
  const asarPath = chooseAsar(sodaRoot);
  if (!asarPath) throw new Error('Soda Music main.asar was not found');
  const backup = `${asarPath}.qishui-backup`;
  if (!fs.existsSync(backup)) fs.copyFileSync(asarPath, backup);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'qishui-asar-'));
  try {
    await asar.extractAll(asarPath, temp);
    const assets = path.join(temp, 'assets');
    fs.mkdirSync(assets, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'soda-plugin-poc.js'), path.join(assets, 'soda-plugin-poc.js'));
    fs.copyFileSync(path.join(__dirname, 'soda-plugin-poc.css'), path.join(assets, 'soda-plugin-poc.css'));
    injectPluginIntoMainHtml(temp);
    const versionRoot = packageRoot(asarPath);
    for (const name of fs.readdirSync(__dirname).filter(value => value.startsWith('soda-plugin-'))) {
      fs.copyFileSync(path.join(__dirname, name), path.join(versionRoot, name));
    }
    await asar.createPackageWithOptions(temp, asarPath, {});

    fs.mkdirSync(pluginRoot, { recursive: true });
    for (const name of [
      'bridge',
      'downloader',
      'tools',
      'qishui-start-bridge.vbs',
      'qishui-shortcut-launcher.vbs',
      'uninstall-helper.cjs',
      'uninstall-plugin.bat',
      'plugin-version.txt',
    ]) {
      await replacePath(path.join(__dirname, name), path.join(pluginRoot, name));
    }
    createPluginShortcut(pluginRoot, sodaRoot);
    fs.writeFileSync(path.join(pluginRoot, 'install-manifest.json'), JSON.stringify({
      pluginVersion: fs.readFileSync(path.join(__dirname, 'plugin-version.txt'), 'utf8').trim(),
      asarPath,
      backup,
      versionRoot,
      appPath: path.join(resolveActiveShellRoot(sodaRoot), 'resources', 'app.asar'),
      shortcutName: 'QiShuiMusicPlugins.lnk',
    }, null, 2));
    console.log(`Installed to: ${sodaRoot}`);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

const sodaRoot = process.argv[3];
if (!sodaRoot) throw new Error('Missing Soda Music installation path');
install(path.resolve(sodaRoot)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
