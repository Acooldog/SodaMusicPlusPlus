'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const asar = require(path.join(__dirname, 'tools', 'node_modules', '@electron', 'asar', 'lib', 'asar.js'));

function chooseAsar(root) {
  const packageAsar = choosePackageAsar(root);
  if (packageAsar) return packageAsar;
  const activeAsar = chooseLauncherAsar(root);
  if (activeAsar) return activeAsar;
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

function choosePackageAsar(root) {
  const configPath = path.join(root, 'Packages', 'config.json');
  if (!fs.existsSync(configPath)) return undefined;
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const latestVersion = String(config.latestVersion || '').trim();
    if (!latestVersion) return undefined;
    const candidate = path.join(root, 'Packages', latestVersion, 'main.asar');
    return fs.existsSync(candidate) ? candidate : undefined;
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
      const currentPath = String(config.cur_path || '').trim();
      if (!currentPath || path.basename(versionRoot) !== currentPath) continue;
      const candidate = path.join(versionRoot, 'resources', 'main.asar');
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      continue;
    }
  }
  return undefined;
}

function packageRoot(asarPath) {
  return path.basename(path.dirname(asarPath)) === 'resources'
    ? path.dirname(path.dirname(asarPath))
    : path.dirname(asarPath);
}

function resolveActiveShellRoot(root) {
  const versionRoots = fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => path.join(root, entry.name));
  for (const versionRoot of versionRoots) {
    const configPath = path.join(versionRoot, 'launcher_config.json');
    if (!fs.existsSync(configPath)) continue;
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (path.basename(versionRoot) === String(config.cur_path || '').trim()) return versionRoot;
    } catch {
      continue;
    }
  }
  return packageRoot(chooseAsar(root));
}

async function install(sodaRoot) {
  const asarPath = chooseAsar(sodaRoot);
  if (!asarPath) throw new Error('未找到汽水音乐 main.asar');
  const backup = `${asarPath}.qishui-backup`;
  if (!fs.existsSync(backup)) fs.copyFileSync(asarPath, backup);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'qishui-asar-'));
  try {
    await asar.extractAll(asarPath, temp);
    const assets = path.join(temp, 'assets');
    fs.mkdirSync(assets, { recursive: true });
    fs.copyFileSync(path.join(__dirname, 'soda-plugin-poc.js'), path.join(assets, 'soda-plugin-poc.js'));
    fs.copyFileSync(path.join(__dirname, 'soda-plugin-poc.css'), path.join(assets, 'soda-plugin-poc.css'));
    const versionRoot = packageRoot(asarPath);
    for (const file of fs.readdirSync(__dirname).filter(name => name.startsWith('soda-plugin-'))) {
      fs.copyFileSync(path.join(__dirname, file), path.join(versionRoot, file));
    }
    await asar.createPackageWithOptions(temp, asarPath, {});
    const pluginRoot = path.join(sodaRoot, 'QiShuiMusicPlugins');
    fs.mkdirSync(pluginRoot, { recursive: true });
    for (const file of ['bridge', 'tools', 'qishui-start-bridge.vbs', 'qishui-shortcut-launcher.vbs']) {
      const source = path.join(__dirname, file);
      const target = path.join(pluginRoot, file);
      fs.cpSync(source, target, { recursive: true, force: true });
    }
    fs.writeFileSync(path.join(pluginRoot, 'install-manifest.json'), JSON.stringify({
      asarPath,
      backup,
      versionRoot,
      appPath: path.join(resolveActiveShellRoot(sodaRoot), 'resources', 'app.asar'),
    }, null, 2));
    console.log(`已安装到: ${sodaRoot}`);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

const sodaRoot = process.argv[3];
if (!sodaRoot) throw new Error('缺少汽水音乐路径');
install(path.resolve(sodaRoot)).catch(error => { console.error(error.message); process.exitCode = 1; });
