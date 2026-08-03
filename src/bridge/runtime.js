'use strict';

const os = require('os');
const fs = require('fs');
const path = require('path');

function firstExisting(paths, filesystem = fs) {
  return paths.find(candidate => candidate && filesystem.existsSync(candidate));
}

function findSodaInstallRoot(env, filesystem) {
  const explicitRoot = env.QISHUI_SODA_ROOT;
  if (explicitRoot && filesystem.existsSync(path.join(explicitRoot, 'SodaMusicLauncher.exe'))) {
    return explicitRoot;
  }
  const userHome = env.USERPROFILE || os.homedir();
  const driveLetters = [];
  for (let code = 65; code <= 90; code += 1) {
    const letter = String.fromCharCode(code);
    try {
      if (filesystem.existsSync(letter + ':\\')) driveLetters.push(letter);
    } catch (_) {}
  }
  const candidates = new Set();
  for (const base of [
    path.join(userHome, 'AppData', 'Local', 'Programs', 'Soda Music'),
    path.join(userHome, 'AppData', 'Local', 'Soda Music'),
  ]) candidates.add(base);
  for (const letter of driveLetters) {
    const driveHome = letter + ':' + userHome.slice(2);
    for (const base of [
      path.join(driveHome, 'AppData', 'Local', 'Programs', 'Soda Music'),
      path.join(driveHome, 'AppData', 'Local', 'Soda Music'),
      path.join(letter + ':\\Program Files', 'Soda Music'),
      path.join(letter + ':\\Program Files (x86)', 'Soda Music'),
    ]) candidates.add(base);
  }
  for (const candidate of candidates) {
    if (filesystem.existsSync(path.join(candidate, 'SodaMusicLauncher.exe'))) {
      return candidate;
    }
  }
  return '';
}

function findDeviceNode(root, filesystem) {
  if (!root || !filesystem.existsSync(root)) return undefined;
  const preferred = [
    path.join(root, '3.1.0', 'resources', 'app.asar.unpacked', 'device.node'),
    path.join(root, 'Packages', '3.6.0', 'app.asar.unpacked', 'device.node'),
    path.join(root, 'Packages', '3.5.1', 'app.asar.unpacked', 'device.node'),
  ];
  for (const candidate of preferred) {
    if (filesystem.existsSync(candidate)) return candidate;
  }
  const queue = [root];
  while (queue.length) {
    const current = queue.shift();
    let entries;
    try {
      entries = filesystem.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === 'device.node') return full;
      if (entry.isDirectory() && entry.name !== 'app.asar') queue.push(full);
    }
  }
  return undefined;
}

function findDeviceNodeAuto(env, filesystem) {
  const driveLetters = [];
  for (let code = 65; code <= 90; code += 1) {
    const letter = String.fromCharCode(code);
    try {
      if (!filesystem.existsSync(letter + ':\\')) continue;
      driveLetters.push(letter + ':\\');
    } catch (_) {}
  }
  for (const root of driveLetters) {
    const rootDepth = root.split(path.sep).filter(Boolean).length;
    const queue = [{ path: root, depth: rootDepth }];
    const visited = new Set([root]);
    while (queue.length) {
      const { path: current, depth } = queue.shift();
      if (depth > 12) continue;
      try {
        const entries = filesystem.readdirSync(current, { withFileTypes: true });
        for (const entry of entries) {
          const full = path.join(current, entry.name);
          if (entry.isFile() && entry.name.toLowerCase() === 'device.node') return full;
          if (entry.isDirectory() && depth < 12 && !entry.name.startsWith('.') && !visited.has(full)) {
            visited.add(full);
            queue.push({ path: full, depth: depth + 1 });
          }
        }
      } catch (_) {}
    }
  }
  return undefined;
}

function createRuntimeResolver({ env = process.env, home = os.homedir(), temp = os.tmpdir(), filesystem = fs } = {}) {
  return function resolveRuntime() {
    const userHome = env.USERPROFILE || home;
    const installRoot = findSodaInstallRoot(env, filesystem);
    const pluginRoot = env.QISHUI_PLUGIN_ROOT
      ? env.QISHUI_PLUGIN_ROOT
      : (installRoot ? path.join(installRoot, 'QiShuiMusicPlugins') : path.join(__dirname, '..'));
    let packageVersion = '3.6.1';
    if (installRoot) {
      try {
        const configPath = path.join(installRoot, 'Packages', 'config.json');
        const config = JSON.parse(filesystem.readFileSync(configPath, 'utf8'));
        if (typeof config.latestVersion === 'string' && /^[0-9.]+$/.test(config.latestVersion)) {
          packageVersion = config.latestVersion;
        }
      } catch (_) {}
    }
    const packageRoot = installRoot ? path.join(installRoot, 'Packages', packageVersion) : '';
    const explicitDevice = env.QISHUI_DEVICE_NODE;
    const resolvedDevice = explicitDevice
      ? (filesystem.existsSync(explicitDevice) ? explicitDevice : undefined)
      : (installRoot ? findDeviceNode(installRoot, filesystem) : undefined)
        || findDeviceNodeAuto(env, filesystem);
    return {
      script: firstExisting([
        path.join(pluginRoot, 'bridge', 'restore_cache.js'),
        path.join(userHome, '.codex', 'skills', 'qishui-music', 'scripts', 'restore_cache.js'),
        path.join(__dirname, 'restore_cache.js'),
      ], filesystem),
      lmdb: firstExisting([
        path.join(pluginRoot, 'bridge', 'node_modules', 'lmdb'),
        path.join(temp, 'qishui-lmdb-reader', 'node_modules', 'lmdb'),
        path.join(temp, 'soda-lmdb-reader', 'node_modules', 'lmdb'),
      ], filesystem),
      device: resolvedDevice,
      ffmpeg: firstExisting([
        path.join(pluginRoot, 'bridge', 'ffmpeg.exe'),
      ], filesystem) || 'ffmpeg',
      cacheDir: path.join(
        env.APPDATA || path.join(userHome, 'AppData', 'Roaming'),
        'SodaMusic',
        'LunaCacheV2',
      ),
    };
  };
}

module.exports = { createRuntimeResolver, firstExisting };
