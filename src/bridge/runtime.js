'use strict';

const os = require('os');
const fs = require('fs');
const path = require('path');

function firstExisting(paths, filesystem = fs) {
  return paths.find(candidate => candidate && filesystem.existsSync(candidate));
}

function versionName(value) {
  const candidate = String(value || '').trim();
  return /^\d+(?:\.\d+)+$/.test(candidate) ? candidate : '';
}

function readVersionFromConfig(configPath, filesystem) {
  try {
    const config = JSON.parse(filesystem.readFileSync(configPath, 'utf8'));
    return versionName(config.cur_path || config.latestVersion);
  } catch (_) {
    return '';
  }
}

function deviceCandidates(root) {
  return [
    path.join(root, 'resources', 'app.asar.unpacked', 'device.node'),
    path.join(root, 'app.asar.unpacked', 'device.node'),
  ];
}

function resolveDeviceNode(installRoot, activeExecutableDir, filesystem = fs) {
  const launcherVersion = readVersionFromConfig(path.join(installRoot, 'launcher_config.json'), filesystem);
  const packageVersion = readVersionFromConfig(path.join(installRoot, 'Packages', 'config.json'), filesystem);
  const roots = [
    activeExecutableDir,
    launcherVersion ? path.join(installRoot, launcherVersion) : '',
    packageVersion ? path.join(installRoot, 'Packages', packageVersion) : '',
  ];
  return firstExisting(roots.filter(Boolean).flatMap(deviceCandidates), filesystem);
}

function createRuntimeResolver({ env = process.env, home = os.homedir(), temp = os.tmpdir(), filesystem = fs } = {}) {
  return function resolveRuntime() {
    const userHome = env.USERPROFILE || home;
    const installRoot = env.QISHUI_SODA_ROOT || 'M:\\Soda Music';
    const pluginRoot = env.QISHUI_PLUGIN_ROOT || path.join(installRoot, 'QiShuiMusicPlugins');
    return {
      script: firstExisting([
        path.join(pluginRoot, 'bridge', 'restore_cache.js'),
        path.join(userHome, '.codex', 'skills', 'qishui-music', 'scripts', 'restore_cache.js'),
      ], filesystem),
      lmdb: firstExisting([
        path.join(pluginRoot, 'bridge', 'node_modules', 'lmdb'),
        path.join(temp, 'qishui-lmdb-reader', 'node_modules', 'lmdb'),
        path.join(temp, 'soda-lmdb-reader', 'node_modules', 'lmdb'),
      ], filesystem),
      device: resolveDeviceNode(installRoot, '', filesystem),
      ffmpeg: firstExisting([
        path.join(pluginRoot, 'bridge', 'ffmpeg.exe'),
        'M:\\ffmpeg-6.0-full_build\\ffmpeg-6.0-full_build\\bin\\ffmpeg.exe',
      ], filesystem) || 'ffmpeg',
      cacheDir: path.join(
        env.APPDATA || path.join(userHome, 'AppData', 'Roaming'),
        'SodaMusic',
        'LunaCacheV2',
      ),
    };
  };
}

module.exports = { createRuntimeResolver, firstExisting, resolveDeviceNode };
