'use strict';

const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const HOST = '127.0.0.1';
const PORT = 18765;
const MAX_BODY_BYTES = 256 * 1024;
const RESTORE_TIMEOUT_MS = 180000;
const sseClients = new Set();
const bridgeLogPath = path.join(__dirname, 'debug', 'qishui-bridge.log');

function bridgeLog(event, detail = {}) {
  try {
    fs.mkdirSync(path.dirname(bridgeLogPath), { recursive: true });
    fs.appendFileSync(bridgeLogPath, `${JSON.stringify({ at: new Date().toISOString(), event, detail })}\n`);
  } catch (_) {}
}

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

function jobIdFor(input) {
  return typeof input?.jobId === 'string' && input.jobId.trim()
    ? input.jobId.trim()
    : crypto.randomUUID();
}

function emitDownloadEvent(event, input, jobId, detail = {}) {
  const payload = {
    jobId,
    title: typeof input?.title === 'string' ? input.title : '',
    artist: typeof input?.artist === 'string' ? input.artist : '',
    album: typeof input?.album === 'string' ? input.album : '',
    quality: typeof input?.quality === 'string' ? input.quality : '',
    ...detail,
  };
  const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(message);
    } catch (_) {
      sseClients.delete(client);
    }
  }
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

function normalizeCacheQuality(value) {
  return value === 'hi_res' ? 'highest' : value;
}

function normalizeMetadataText(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/\s+(?:SVIP|VIP)$/i, '')
    .trim();
}

function normalizeCacheArtist(value) {
  const normalized = normalizeMetadataText(value);
  const primary = normalized.split(/\s*[,，、/]\s*/).filter(Boolean)[0];
  return primary || normalized;
}

function friendlyRestoreError(message, quality = '') {
  if (String(message).includes('No matching resourceId or chunkId')) {
    const label = quality === 'lossless' ? '\u65e0\u635f\u97f3\u8d28' : quality;
    return label
      ? `\u6c7d\u6c34\u5c1a\u672a\u751f\u6210\u5f53\u524d\u6b4c\u66f2\u7684${label}\u7f13\u5b58\uff0c\u672a\u627e\u5230\u5bf9\u5e94\u7684 chunkId`
      : '\u6c7d\u6c34\u5c1a\u672a\u751f\u6210\u5f53\u524d\u6b4c\u66f2\u7f13\u5b58\uff0c\u672a\u627e\u5230\u5bf9\u5e94\u7684 chunkId';
  }
  return message;
}

function runRestore(input, jobId) {
  const requestedQuality = requiredText(input.quality, 'quality', 64);
  const quality = normalizeCacheQuality(requestedQuality);
  const outputDir = requiredText(input.outputDir, 'outputDir');
  const trackId = typeof input.trackId === 'string' ? input.trackId.trim() : '';
  const requestedTitle = typeof input.title === 'string' ? input.title.trim() : '';
  const requestedArtist = typeof input.artist === 'string' ? input.artist.trim() : '';
  const requestedAlbum = typeof input.album === 'string' ? input.album.trim() : '';
  const title = normalizeMetadataText(requestedTitle);
  const artist = normalizeCacheArtist(requestedArtist);
  const album = normalizeMetadataText(requestedAlbum);
  if (!trackId && !title && !artist && !album) {
    throw new Error('trackId or metadata is required');
  }

  bridgeLog('restore-start', {
    jobId,
    trackId,
    requestedTitle,
    requestedArtist,
    requestedAlbum,
    title,
    artist,
    album,
    requestedQuality,
    quality,
    outputDir,
  });

  emitDownloadEvent('download-started', input, jobId, {
    status: 'downloading',
    progress: 0,
    phase: '\u51c6\u5907\u6062\u590d\u7f13\u5b58',
  });

  const runtime = resolveRuntime();
  if (!runtime.script || !runtime.lmdb || !runtime.device) {
    bridgeLog('restore-dependencies-missing', {
      jobId,
      script: Boolean(runtime.script),
      lmdb: Boolean(runtime.lmdb),
      device: Boolean(runtime.device),
    });
    throw new Error('local restore dependencies are missing');
  }
  fs.mkdirSync(outputDir, { recursive: true });
  emitDownloadEvent('download-progress', input, jobId, {
    status: 'downloading',
    progress: 12,
    phase: '\u7b49\u5f85\u7f13\u5b58\u6587\u4ef6',
  });
  const args = [
    runtime.script,
    '--cache-dir', runtime.cacheDir,
    '--output-dir', outputDir,
    '--lmdb-module', runtime.lmdb,
    '--device-node', runtime.device,
    '--quality', quality,
    '--fuzzy',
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
    const startedAt = Date.now();
    const child = spawn(process.execPath, args, {
      cwd: path.dirname(runtime.script),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const progressTimer = setInterval(() => {
      if (settled) return;
      const elapsed = Date.now() - startedAt;
      const progress = Math.min(55, 18 + Math.floor(Math.min(1, elapsed / 120000) * 37));
      emitDownloadEvent('download-progress', input, jobId, {
        status: 'downloading',
        progress,
        phase: '\u7b49\u5f85\u6c7d\u6c34\u751f\u6210\u7f13\u5b58\u5e76\u6062\u590d\u97f3\u9891',
      });
    }, 500);
    const stopProgress = () => clearInterval(progressTimer);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      stopProgress();
      child.kill();
      emitDownloadEvent('download-failed', input, jobId, {
        status: 'failed',
        progress: 100,
        phase: '\u6062\u590d\u8d85\u65f6',
        error: '\u672c\u5730\u6062\u590d\u8d85\u65f6',
      });
      bridgeLog('restore-timeout', { jobId, outputDir });
      reject(new Error('local restore timed out'));
    }, RESTORE_TIMEOUT_MS);
    child.stdout.on('data', data => { stdout += data.toString(); });
    child.stderr.on('data', data => { stderr += data.toString(); });
    child.once('error', error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stopProgress();
      emitDownloadEvent('download-failed', input, jobId, {
        status: 'failed',
        progress: 100,
        phase: '\u542f\u52a8\u6062\u590d\u8fdb\u7a0b\u5931\u8d25',
        error: error?.message || String(error),
      });
      bridgeLog('restore-process-error', { jobId, message: error?.message || String(error) });
      reject(error);
    });
    child.once('close', code => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stopProgress();
      const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
      let result;
      try { result = lines.length ? JSON.parse(lines[lines.length - 1]) : undefined; } catch (_) {}
      if (code === 0 && result?.ok !== false) {
        emitDownloadEvent('download-progress', input, jobId, {
          status: 'downloading',
          progress: 92,
          phase: '\u5199\u5165\u97f3\u9891\u6807\u7b7e',
          chunkId: result?.chunkId || '',
        });
        emitDownloadEvent('download-completed', input, jobId, {
          status: 'completed',
          progress: 100,
          phase: '\u4e0b\u8f7d\u5b8c\u6210',
          chunkId: result?.chunkId || '',
          output: result?.output || '',
          validated: result?.validated === true,
          size: result?.size || 0,
        });
        bridgeLog('restore-finished', {
          jobId,
          chunkId: result?.chunkId || '',
          output: result?.output || '',
          validated: result?.validated === true,
          size: result?.size || 0,
        });
        resolve(result || { ok: true });
        return;
      }
      const error = result?.error || stderr.trim() || `restore exited with code ${code}`;
      const friendlyError = friendlyRestoreError(error, quality);
      emitDownloadEvent('download-failed', input, jobId, {
        status: 'failed',
        progress: 100,
        phase: '\u6062\u590d\u5931\u8d25',
        error: friendlyError,
      });
      bridgeLog('restore-failed', { jobId, error, friendlyError, outputDir });
      reject(new Error(friendlyError));
    });
  });
}

const server = http.createServer(async (request, response) => {
  let input = {};
  let jobId = '';
  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {});
    return;
  }
  if (request.method === 'GET' && request.url === '/health') {
    sendJson(response, 200, { ok: true, service: 'qishui-local-bridge' });
    return;
  }
  if (request.method === 'GET' && request.url === '/events') {
    response.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'access-control-allow-origin': '*',
      'x-accel-buffering': 'no',
    });
    response.write('retry: 2000\n\nevent: ready\ndata: {"ok":true}\n\n');
    sseClients.add(response);
    request.on('close', () => sseClients.delete(response));
    return;
  }
  if (request.method !== 'POST' || request.url !== '/restore') {
    sendJson(response, 404, { ok: false, error: 'not found' });
    return;
  }
  try {
    input = await readJson(request);
    jobId = jobIdFor(input);
    const result = await runRestore(input, jobId);
    sendJson(response, 200, { ok: true, result });
  } catch (error) {
    const friendlyError = friendlyRestoreError(
      error?.message || String(error),
      normalizeCacheQuality(typeof input.quality === 'string' ? input.quality : ''),
    );
    if (jobId) {
      emitDownloadEvent('download-failed', input, jobId, {
        status: 'failed',
        progress: 100,
        phase: '\u6062\u590d\u5931\u8d25',
        error: friendlyError,
      });
    }
    bridgeLog('request-failed', { jobId, message: friendlyError });
    sendJson(response, 400, { ok: false, error: friendlyError });
  }
});

const heartbeat = setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': heartbeat\n\n');
    } catch (_) {
      sseClients.delete(client);
    }
  }
}, 15000);
heartbeat.unref?.();

server.on('error', error => {
  if (error.code !== 'EADDRINUSE') console.error('[QiShuiBridge]', error);
  process.exitCode = error.code === 'EADDRINUSE' ? 0 : 1;
});

server.listen(PORT, HOST, () => {
  bridgeLog('bridge-started', { host: HOST, port: PORT });
  console.log(`[QiShuiBridge] listening on http://${HOST}:${PORT}`);
});
