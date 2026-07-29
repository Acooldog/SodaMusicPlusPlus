import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const buildDir = path.join(root, 'build');
const packageMetadata = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const pluginVersion = String(packageMetadata.version || '').trim();
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(pluginVersion)) {
  throw new Error('package.json must contain a semantic plugin version');
}
const entryManifest = await readFile(path.join(root, 'src', 'entry.js'), 'utf8');
const runtimePaths = [...entryManifest.matchAll(/'\.\/presentation\/runtime\/([^']+\.js)'/g)]
  .map(match => path.join(root, 'src', 'presentation', 'runtime', match[1]));
if (!runtimePaths.length) throw new Error('No runtime chunks found in src/entry.js');

await mkdir(buildDir, { recursive: true });
const runtimeSource = (await Promise.all(runtimePaths.map(file => readFile(file, 'utf8')))).join('\n');
const runtimeVersionPattern = /const version = '[^']*';/;
if (!runtimeVersionPattern.test(runtimeSource)) {
  throw new Error('Runtime version declaration is missing');
}
const versionedRuntimeSource = runtimeSource.replace(
  runtimeVersionPattern,
  `const version = '${pluginVersion}';`,
);
const styleParts = [
  'soda-plugin-poc.css',
  'download.css',
  'visual-drawer.css',
  'visual-settings.css',
  'audio-dialog.css',
  'visual-stage.css',
  'visual-stage-overlays.css',
  'feedback.css',
];
const styleSource = (await Promise.all(styleParts.map(file => readFile(
  path.join(root, 'src', 'style', file),
  'utf8',
)))).join('\n');
const virtualEntry = path.join(buildDir, '.plugin-entry.js');
const sourceImports = [
  "import { audioQualityLabelMap, audioQualityOptions, audioQualityOrder, availableAudioQualityKeys, bestAvailableAudioQuality, fallbackAudioQuality, normalizeAudioQuality, qualityFallbackChain } from '../src/domain/audio-quality.js';",
  "import { audioFormatLabel, audioFormatOptions, normalizeAudioFormat } from '../src/domain/audio-format.js';",
  "import { createDownloadApplicationService } from '../src/application/download-service.js';",
  "import { createDownloadScheduler } from '../src/application/download-scheduler.js';",
  "import { createSettingsStore } from '../src/infrastructure/settings-store.js';",
  "import { createDownloadRepository } from '../src/infrastructure/download-repository.js';",
  "import { createBridgeClient, createNativeCacheGateway } from '../src/infrastructure/bridge-client.js';",
  "import { createTaskbarController } from '../src/infrastructure/taskbar-controller.js';",
  "import { createDownloadController } from '../src/presentation/download-controller.js';",
].join('\n');
await writeFile(virtualEntry, `${sourceImports}\n\n(() => {\n${versionedRuntimeSource}\n})();\n`, 'utf8');

await build({
  entryPoints: [virtualEntry],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  legalComments: 'none',
  outfile: path.join(buildDir, 'soda-plugin-poc.js'),
});
await writeFile(path.join(buildDir, 'soda-plugin-poc.css'), styleSource, 'utf8');
