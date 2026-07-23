'use strict';

const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const HOST = '127.0.0.1';
const PORT = 18765;
const MAX_BODY_BYTES = 256 * 1024;
const RESTORE_TIMEOUT_MS = 180000;

function firstExisting(paths) {
  return paths.find(candidate => candidate && fs.existsSync(candidate));
}

function resolveRuntime() {
  const home = process.env.USERPROFILE || os.homedir();
  const temp = os.tmpdir();
  const installRoot = process.env.QISHUI_SODA_ROOT || 'M:\\Soda Music';
  let packageVersion = '3.6.1';
  try {
    const configPath = path.join(installRoot, 'Packages', 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (typeof config.latestVersion === 'string' && /^[0-9.]+$/.test(config.latestVersion)) {
      packageVersion = config.latestVersion;
    }
  } catch (_) {}
  const packageRoot = path.join(installRoot, 'Packages', packageVersion);
  return {
    script: firstExisting([
      path.join(home, '.codex', 'skills', 'qishui-music', 'scripts', 'restore_cache.js'),
    ]),
    lmdb: firstExisting([
      path.join(temp, 'qishui-lmdb-reader', 'node_modules', 'lmdb'),
      path.join(temp, 'soda-lmdb-reader', 'node_modules', 'lmdb'),
    ]),
    device: firstExisting([
      path.join(packageRoot, 'app.asar.unpacked', 'device.node'),
    ]),
    ffmpeg: firstExisting([
      'M:\\ffmpeg-6.0-full_build\\ffmpeg-6.0-full_build\\bin\\ffmpeg.exe',
    ]) || 'ffmpeg',
    cacheDir: path.join(
      process.env.APPDATA || path.join(home, 'AppData', 'Roaming'),
      'SodaMusic',
      'LunaCacheV2',
    ),
  };
}

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'POST, OPTIONS',
    'content-length': Buffer.byteLength(body),
  });
  response.end(body);
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => {
      size += Buffer.byteLength(chunk);
      if (size > MAX_BODY_BYTES) {
        reject(new Error('request body is too large'));
        request.destroy();
        return;
      }
      body += chunk;
    });
    request.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (_) {
        reject(new Error('request body is not valid JSON'));
      }
    });
    request.on('error', reject);
  });
}

function requiredText(value, name, maxLength = 32768) {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw new Error(`${name} is invalid`);
  }
  return value.trim();
}

function runRestore(input) {
  const quality = requiredText(input.quality, 'quality', 64);
  const outputDir = requiredText(input.outputDir, 'outputDir');
  const trackId = typeof input.trackId === 'string' ? input.trackId.trim() : '';
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const artist = typeof input.artist === 'string' ? input.artist.trim() : '';
  const album = typeof input.album === 'string' ? input.album.trim() : '';
  if (!trackId && !title && !artist && !album) {
    throw new Error('trackId or metadata is required');
  }

  const runtime = resolveRuntime();
  if (!runtime.script || !runtime.lmdb || !runtime.device) {
    throw new Error('local restore dependencies are missing');
  }
  fs.mkdirSync(outputDir, { recursive: true });
  const args = [
    runtime.script,
    '--cache-dir', runtime.cacheDir,
    '--output-dir', outputDir,
    '--lmdb-module', runtime.lmdb,
    '--device-node', runtime.device,
    '--quality', quality,
    '--wait-ms', '120000',
    '--ffmpeg', runtime.ffmpeg,
  ];
  if (trackId) args.push('--track-id', trackId);
  for (const [name, value] of [['title', title], ['artist', artist], ['album', album]]) {
    if (value) args.push(`--${name}`, value);
  }

  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const child = spawn(process.execPath, args, {
      cwd: path.dirname(runtime.script),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new Error('local restore timed out'));
    }, RESTORE_TIMEOUT_MS);
    child.stdout.on('data', data => { stdout += data.toString(); });
    child.stderr.on('data', data => { stderr += data.toString(); });
    child.once('error', error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', code => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
      let result;
      try { result = lines.length ? JSON.parse(lines[lines.length - 1]) : undefined; } catch (_) {}
      if (code === 0 && result?.ok !== false) {
        resolve(result || { ok: true });
        return;
      }
      reject(new Error(result?.error || stderr.trim() || `restore exited with code ${code}`));
    });
  });
}

const server = http.createServer(async (request, response) => {
  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {});
    return;
  }
  if (request.method === 'GET' && request.url === '/health') {
    sendJson(response, 200, { ok: true, service: 'qishui-local-bridge' });
    return;
  }
  if (request.method !== 'POST' || request.url !== '/restore') {
    sendJson(response, 404, { ok: false, error: 'not found' });
    return;
  }
  try {
    const input = await readJson(request);
    const result = await runRestore(input);
    sendJson(response, 200, { ok: true, result });
  } catch (error) {
    sendJson(response, 400, { ok: false, error: error?.message || String(error) });
  }
});

server.on('error', error => {
  if (error.code !== 'EADDRINUSE') console.error('[QiShuiBridge]', error);
  process.exitCode = error.code === 'EADDRINUSE' ? 0 : 1;
});

server.listen(PORT, HOST, () => {
  console.log(`[QiShuiBridge] listening on http://${HOST}:${PORT}`);
});
