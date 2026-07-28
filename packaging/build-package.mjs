import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(root, '..');
const buildRoot = path.join(projectRoot, 'build');
const stage = path.join(buildRoot, 'QiShuiMusicPlugins-package');
const bridgeStage = path.join(stage, 'bridge');
const toolsStage = path.join(stage, 'tools');
const restoreScriptSource = path.join(projectRoot, 'packaging', 'bridge', 'restore_cache.js');
const ffmpegSource = process.env.FFMPEG_PATH || 'M:/ffmpeg-6.0-full_build/ffmpeg-6.0-full_build/bin/ffmpeg.exe';

await execFileSync(process.execPath, [path.join(projectRoot, 'src', 'build.mjs')], { cwd: projectRoot, stdio: 'inherit' });
await rm(stage, { recursive: true, force: true });
await mkdir(bridgeStage, { recursive: true });
await mkdir(toolsStage, { recursive: true });

await cp(path.join(buildRoot, 'soda-plugin-poc.js'), path.join(stage, 'soda-plugin-poc.js'));
await cp(path.join(buildRoot, 'soda-plugin-poc.css'), path.join(stage, 'soda-plugin-poc.css'));
for (const file of ['qishui-start-bridge.vbs', 'qishui-shortcut-launcher.vbs']) {
  await cp(path.join(projectRoot, file), path.join(stage, file));
}
for (const file of ['entry.js', 'events.js', 'http-server.js', 'logger.js', 'restore-input.js', 'restore-service.js', 'runtime.js']) {
  await cp(path.join(projectRoot, 'src', 'bridge', file), path.join(bridgeStage, file));
}
if (!existsSync(restoreScriptSource)) {
  throw new Error(`缺少仓库内缓存恢复脚本: ${restoreScriptSource}`);
}
await cp(restoreScriptSource, path.join(bridgeStage, 'restore_cache.js'));
if (existsSync(ffmpegSource)) await cp(ffmpegSource, path.join(bridgeStage, 'ffmpeg.exe'));
for (const [source, target] of [
  ['下载.png', 'soda-plugin-download.png'],
  ['全屏.png', 'soda-plugin-fullscreen.png'],
  ['列表.png', 'soda-plugin-list.png'],
  ['左箭头.png', 'soda-plugin-left-arrow.png'],
  ['缩小.png', 'soda-plugin-shrink.png'],
  ['设 置.png', 'soda-plugin-settings.png'],
]) await cp(path.join(projectRoot, 'img', source), path.join(stage, target));

await writeFile(path.join(bridgeStage, 'package.json'), JSON.stringify({ private: true, dependencies: { lmdb: '^3.4.2' }, type: 'commonjs' }, null, 2));
if (process.platform === 'win32') {
  execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm install --omit=dev --no-package-lock'], { cwd: bridgeStage, stdio: 'inherit' });
} else {
  execFileSync('npm', ['install', '--omit=dev', '--no-package-lock'], { cwd: bridgeStage, stdio: 'inherit' });
}
await cp(process.execPath, path.join(toolsStage, 'node.exe'));
await cp(path.join(projectRoot, 'node_modules'), path.join(toolsStage, 'node_modules'), { recursive: true });
await cp(path.join(projectRoot, 'packaging', 'install-helper.cjs'), path.join(stage, 'install-helper.cjs'));
await cp(path.join(projectRoot, 'packaging', 'uninstall-helper.cjs'), path.join(stage, 'uninstall-helper.cjs'));
await cp(path.join(projectRoot, 'packaging', 'QiShuiMusicPlugins-Install.ps1'), path.join(stage, 'QiShuiMusicPlugins-Install.ps1'));
await cp(path.join(projectRoot, 'packaging', 'QiShuiMusicPlugins-Uninstall.ps1'), path.join(stage, 'QiShuiMusicPlugins-Uninstall.ps1'));
await cp(path.join(projectRoot, 'packaging', 'run-install.cmd'), path.join(stage, 'run-install.cmd'));
await cp(path.join(projectRoot, 'packaging', 'run-uninstall.cmd'), path.join(stage, 'run-uninstall.cmd'));

const archive = path.join(buildRoot, 'QiShuiMusicPlugins-package.zip');
await rm(archive, { force: true });
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${stage}\\*' -DestinationPath '${archive}' -Force`], { stdio: 'inherit' });

const payload = path.join(buildRoot, 'QiShuiMusicPlugins-payload.zip');
await rm(payload, { force: true });
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${stage}\\*' -DestinationPath '${payload}' -Force`], { stdio: 'inherit' });

function innoValue(value) {
  return value.replace(/"/g, '""');
}

async function createInstallerExe({ target, helper, friendlyName }) {
  const scriptPath = path.join(buildRoot, `${path.basename(target, '.exe')}.iss`);
  const tempPackage = '{tmp}\\QiShuiMusicPlugins-package';
  const launcher = helper.includes('Install') ? 'run-install.cmd' : 'run-uninstall.cmd';
  const script = `[Setup]\nAppName=${friendlyName}\nAppVersion=1.0.0.0\nDefaultDirName={tmp}\\QiShuiMusicPluginsInstaller\nDisableDirPage=yes\nDisableProgramGroupPage=yes\nDisableReadyPage=yes\nUninstallable=no\nPrivilegesRequired=lowest\nOutputDir=${innoValue(buildRoot)}\nOutputBaseFilename=${path.basename(target, '.exe')}\nCompression=lzma2/max\nSolidCompression=yes\nWizardStyle=modern\n\n[Files]\nSource: "${innoValue(stage)}\\*"; DestDir: "${tempPackage}"; Flags: recursesubdirs ignoreversion\n\n[Run]\nFilename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File \"${tempPackage}\\${helper}\""; WorkingDir: "${tempPackage}"; Flags: waituntilterminated\n`;
  const normalizedScript = script.replace(/\[Run\][\s\S]*$/, `[Run]\nFilename: "${tempPackage}\\${launcher}"; WorkingDir: "${tempPackage}"; Flags: waituntilterminated\n`);
  await writeFile(scriptPath, normalizedScript, 'ascii');
  await rm(target, { force: true });
  execFileSync('ISCC.exe', [scriptPath], { stdio: 'inherit' });
  if (!existsSync(target)) throw new Error(`Inno Setup 未生成文件: ${target}`);
}

const installer = path.join(buildRoot, 'QiShuiMusicPlugins-Installer.exe');
const uninstaller = path.join(buildRoot, 'QiShuiMusicPlugins-Uninstaller.exe');
await createInstallerExe({
  helper: 'QiShuiMusicPlugins-Install.ps1',
  target: installer,
  friendlyName: 'QiShuiMusicPlugins Installer',
});
await createInstallerExe({
  helper: 'QiShuiMusicPlugins-Uninstall.ps1',
  target: uninstaller,
  friendlyName: 'QiShuiMusicPlugins Uninstaller',
});

const installersArchive = path.join(buildRoot, 'QiShuiMusicPlugins-installers.zip');
await rm(installersArchive, { force: true });
execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path '${installer}', '${uninstaller}' -DestinationPath '${installersArchive}' -Force`], { stdio: 'inherit' });
console.log(`Installer EXE created: ${installer}`);
console.log(`Uninstaller EXE created: ${uninstaller}`);
console.log(`Release ZIP created: ${installersArchive}`);
