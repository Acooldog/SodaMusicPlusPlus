'use strict';

const fs = require('fs');
const path = require('path');
const asar = require(path.join(__dirname, 'tools', 'node_modules', '@electron', 'asar', 'lib', 'asar.js'));

async function uninstall(sodaRoot) {
  const pluginRoot = path.join(sodaRoot, 'QiShuiMusicPlugins');
  const manifestPath = path.join(pluginRoot, 'install-manifest.json');
  if (!fs.existsSync(manifestPath)) throw new Error('未找到插件安装记录');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (fs.existsSync(manifest.backup)) fs.copyFileSync(manifest.backup, manifest.asarPath);
  if (manifest.versionRoot && fs.existsSync(manifest.versionRoot)) {
    for (const name of fs.readdirSync(manifest.versionRoot).filter(value => value.startsWith('soda-plugin-'))) {
      fs.rmSync(path.join(manifest.versionRoot, name), { force: true });
    }
  }
  fs.rmSync(pluginRoot, { recursive: true, force: true });
  console.log(`已卸载: ${sodaRoot}`);
}

const sodaRoot = process.argv[3];
if (!sodaRoot) throw new Error('缺少汽水音乐路径');
uninstall(path.resolve(sodaRoot)).catch(error => { console.error(error.message); process.exitCode = 1; });
