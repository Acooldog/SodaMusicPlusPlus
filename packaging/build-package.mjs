import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packagingRoot = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(packagingRoot, '..');
const buildRoot = path.join(projectRoot, 'build');
const stage = path.join(buildRoot, 'QiShuiMusicPlugins-package');
const bridgeStage = path.join(stage, 'bridge');
const toolsStage = path.join(stage, 'tools');
const metadata = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
const pluginVersion = String(metadata.version || '').trim();
const restoreScriptSource = path.join(packagingRoot, 'bridge', 'restore_cache.js');
const ffmpegSource = process.env.FFMPEG_PATH || 'M:/ffmpeg-6.0-full_build/ffmpeg-6.0-full_build/bin/ffmpeg.exe';
const disclaimerFile = path.join(packagingRoot, 'disclaimer.txt');
const userAgreementFile = path.join(packagingRoot, 'user-agreement.txt');
const offlineOnly = process.argv.includes('--offline');

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pluginVersion)) {
  throw new Error('package.json must contain a semantic plugin version');
}

await execFileSync(process.execPath, [path.join(projectRoot, 'src', 'build.mjs')], {
  cwd: projectRoot,
  stdio: 'inherit',
});
await rm(stage, { recursive: true, force: true });
await mkdir(bridgeStage, { recursive: true });
await mkdir(toolsStage, { recursive: true });

const bridgeFiles = [
  'cover-fetcher.js',
  'entry.js',
  'events.js',
  'http-server.js',
  'logger.js',
  'restore-input.js',
  'restore-service.js',
  'runtime.js',
];
const sourceBridgeFiles = (await readdir(path.join(projectRoot, 'src', 'bridge'), { withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name.endsWith('.js'))
  .map(entry => entry.name);
const missingBridgeFiles = sourceBridgeFiles.filter(file => !bridgeFiles.includes(file));
if (missingBridgeFiles.length) {
  throw new Error(`Bridge package manifest is missing: ${missingBridgeFiles.join(', ')}`);
}

await cp(path.join(buildRoot, 'soda-plugin-poc.js'), path.join(stage, 'soda-plugin-poc.js'));
await cp(path.join(buildRoot, 'soda-plugin-poc.css'), path.join(stage, 'soda-plugin-poc.css'));
for (const file of ['qishui-start-bridge.vbs', 'qishui-shortcut-launcher.vbs']) {
  await cp(path.join(projectRoot, file), path.join(stage, file));
}
for (const file of bridgeFiles) {
  await cp(path.join(projectRoot, 'src', 'bridge', file), path.join(bridgeStage, file));
}
if (!existsSync(restoreScriptSource)) {
  throw new Error(`Missing cache restore script: ${restoreScriptSource}`);
}
if (!existsSync(ffmpegSource)) {
  throw new Error(`Missing FFmpeg executable: ${ffmpegSource}`);
}
await cp(restoreScriptSource, path.join(bridgeStage, 'restore_cache.js'));
await cp(ffmpegSource, path.join(bridgeStage, 'ffmpeg.exe'));

for (const [source, target] of [
  ['下载.png', 'soda-plugin-download.png'],
  ['全屏.png', 'soda-plugin-fullscreen.png'],
  ['列表.png', 'soda-plugin-list.png'],
  ['左箭头.png', 'soda-plugin-left-arrow.png'],
  ['缩小.png', 'soda-plugin-shrink.png'],
  ['设 置.png', 'soda-plugin-settings.png'],
]) {
  await cp(path.join(projectRoot, 'img', source), path.join(stage, target));
}

await writeFile(path.join(bridgeStage, 'package.json'), JSON.stringify({
  private: true,
  dependencies: { lmdb: '^3.4.2' },
  type: 'commonjs',
}, null, 2));
if (process.platform === 'win32') {
  execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm install --omit=dev --no-package-lock'], {
    cwd: bridgeStage,
    stdio: 'inherit',
  });
} else {
  execFileSync('npm', ['install', '--omit=dev', '--no-package-lock'], { cwd: bridgeStage, stdio: 'inherit' });
}

await cp(process.execPath, path.join(toolsStage, 'node.exe'));
await cp(path.join(projectRoot, 'node_modules'), path.join(toolsStage, 'node_modules'), { recursive: true });
for (const file of [
  'install-helper.cjs',
  'uninstall-helper.cjs',
  'QiShuiMusicPlugins-Install.ps1',
  'run-install.cmd',
  'INSTALL.txt',
  'UNINSTALL.txt',
]) {
  await cp(path.join(packagingRoot, file), path.join(stage, file));
}
const uninstallBatch = await readFile(path.join(packagingRoot, 'uninstall-plugin.bat'), 'utf8');
await writeFile(path.join(stage, 'uninstall-plugin.bat'), uninstallBatch.replace(/\r?\n/g, '\r\n'), 'ascii');
await writeFile(path.join(stage, 'plugin-version.txt'), `${pluginVersion}\n`, 'ascii');

const staleArtifacts = [
  'QiShuiMusicPlugins-Uninstaller.exe',
  'QiShuiMusicPlugins-Uninstaller.iss',
  'QiShuiMusicPlugins-installers.zip',
  'QiShuiMusicPlugins-package.zip',
  'QiShuiMusicPlugins-payload.zip',
];
async function removeLegacyArtifact(file) {
  const target = path.join(buildRoot, file);
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await rm(target, { force: true });
      return;
    } catch (error) {
      const retryable = ['EBUSY', 'EPERM'].includes(error.code);
      if (!retryable || attempt === 5) throw error;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
}
for (const file of staleArtifacts) {
  await removeLegacyArtifact(file);
}

function powershellValue(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

const offlinePackage = path.join(buildRoot, `QiShuiMusicPlugins-Offline-v${pluginVersion}.zip`);
await removeLegacyArtifact(path.basename(offlinePackage));
execFileSync('powershell.exe', [
  '-NoProfile',
  '-NonInteractive',
  '-Command',
  `Compress-Archive -Path ${powershellValue(path.join(stage, '*'))} -DestinationPath ${powershellValue(offlinePackage)} -Force`,
], { stdio: 'inherit' });
if (!existsSync(offlinePackage)) throw new Error(`Offline package was not created: ${offlinePackage}`);
console.log(`Offline package created: ${offlinePackage}`);
if (offlineOnly) process.exit(0);

function innoValue(value) {
  return value.replace(/"/g, '""');
}

const installer = path.join(buildRoot, 'QiShuiMusicPlugins-Installer.exe');
const scriptPath = path.join(buildRoot, 'QiShuiMusicPlugins-Installer.iss');
const tempPackage = '{tmp}\\QiShuiMusicPlugins-package';
const installerScript = `[Setup]\nAppId=QiShuiMusicPlugins\nAppName=QiShuiMusicPlugins Installer\nAppVersion=${pluginVersion}\nVersionInfoVersion=${pluginVersion}.0\nVersionInfoProductVersion=${pluginVersion}\nDefaultDirName={code:GetDefaultSodaRoot}\nAppendDefaultDirName=no\nDisableDirPage=no\nDirText=请选择汽水音乐安装根目录（目录中必须包含 SodaMusicLauncher.exe）\nDisableProgramGroupPage=yes\nDisableReadyPage=yes\nCreateAppDir=yes\nUninstallable=no\nPrivilegesRequired=lowest\nLicenseFile="${innoValue(disclaimerFile)}"\nOutputDir=${innoValue(buildRoot)}\nOutputBaseFilename=QiShuiMusicPlugins-Installer\nCompression=lzma2/max\nSolidCompression=yes\nWizardStyle=modern\n\n[Files]\nSource: "${innoValue(stage)}\\*"; DestDir: "${tempPackage}"; Flags: recursesubdirs ignoreversion\n\n[Run]\nFilename: "${tempPackage}\\run-install.cmd"; Parameters: """{app}"""; WorkingDir: "${tempPackage}"; Flags: waituntilterminated\n\n[Code]\nvar\n  UserAgreementPage: TInputOptionWizardPage;\n\nfunction GetDefaultSodaRoot(Param: String): String;\nbegin\n  if DirExists('M:\\\\Soda Music') then\n    Result := 'M:\\\\Soda Music'\n  else\n    Result := ExpandConstant('{autopf}\\\\Soda Music');\nend;\n\nprocedure InitializeWizard;\nbegin\n  UserAgreementPage := CreateInputOptionPage(wpWelcome, '用户协议', '请阅读并同意用户协议', '继续安装前必须同意以下条款：', False, True);\n  UserAgreementPage.Add('我已阅读并同意用户协议');\nend;\n\nfunction NextButtonClick(CurPageID: Integer): Boolean;\nbegin\n  Result := True;\n  if (CurPageID = UserAgreementPage.ID) and not UserAgreementPage.Values[0] then begin\n    MsgBox('请先勾选同意用户协议。', mbInformation, MB_OK);\n    Result := False;\n  end;\nend;\n`;

const singleCodeInstallerScript = installerScript
  .replace(/\nDirText=[^\r\n]*/g, '')
  .replace(
    `PrivilegesRequired=lowest\nLicenseFile="${innoValue(disclaimerFile)}"\nOutputDir=`,
    `PrivilegesRequired=lowest\nLicenseFile="${innoValue(disclaimerFile)}"\nInfoBeforeFile="${innoValue(userAgreementFile)}"\nOutputDir=`,
  )
  .replace('DefaultDirName={code:GetDefaultSodaRoot}', 'DefaultDirName=M:/Soda Music')
  .replace(/function GetDefaultSodaRoot\(Param: String\): String;\n.*?end;\n\nprocedure InitializeWizard;/s, 'procedure InitializeWizard;');

await writeFile(scriptPath, `\uFEFF${singleCodeInstallerScript}`, 'utf8');
await rm(installer, { force: true });
execFileSync('ISCC.exe', [scriptPath], { stdio: 'inherit' });
if (!existsSync(installer)) throw new Error(`Inno Setup did not create: ${installer}`);

console.log(`Plugin version: ${pluginVersion}`);
console.log(`Installer EXE created: ${installer}`);
