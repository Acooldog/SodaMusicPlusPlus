#!/usr/bin/env node
'use strict';

const https = require('https');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { promisify } = require('util');

const SODAS_DIR = path.dirname(path.resolve(__filename));
const MUSIC_DIR = path.join(SODAS_DIR, 'music');
const COVER_DIR = path.join(MUSIC_DIR, '封面');
const LYRIC_DIR = path.join(MUSIC_DIR, '歌词');
const STATE_FILE = path.join(SODAS_DIR, '.sodas-state.json');
const LOG_FILE = path.join(SODAS_DIR, '.sodas.log');
const TOOLS_DIR = path.join(SODAS_DIR, 'tools');

const QUALITY_TIERS = ['spatial', 'hi_res', 'lossless', 'highest', 'higher', 'medium'];
const QUALITY_LABELS = {
  medium: '标准音质',
  highest: '极高音质',
  hi_res: '录音室音质',
  lossless: '无损音质',
  spatial: '超清全景声',
  higher: '更高音质',
};

const NODE_MIRRORS = [
  'https://nodejs.org/dist/v22.12.0/node-v22.12.0-win-x64.zip',
  'https://npmmirror.com/mirrors/node/v22.12.0/node-v22.12.0-win-x64.zip',
];
const NPM_REGISTRIES = ['https://registry.npmjs.org', 'https://registry.npmmirror.com'];
const FFMPEG_MIRRORS = [
  'https://registry.npmmirror.com/-/binary/ffmpeg-static/b6.0/ffmpeg-win32-x64',
  'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip',
  'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
];

const BAR_WIDTH = 30;

function log(msg) {
  const line = new Date().toISOString().replace('T', ' ').substring(0, 19) + ' ' + msg;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + '\n', { encoding: 'utf-8' });
  } catch (_e) {
    // ignore
  }
}

function loadState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, { encoding: 'utf-8' }));
  } catch (_e) {
    return {};
  }
}

function saveState(state) {
  try {
    fs.mkdirSync(SODAS_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), { encoding: 'utf-8' });
  } catch (_e) {
    // ignore
  }
}

function sanitize(name) {
  return String(name || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || '未知';
}

function showProgress(percent, text) {
  if (percent < 0) {
    process.stdout.write('\r' + text);
  } else {
    percent = Math.min(Math.max(Math.round(percent), 0), 100);
    const filled = Math.round(BAR_WIDTH * percent / 100);
    const bar = '#'.repeat(filled) + '-'.repeat(BAR_WIDTH - filled);
    process.stdout.write('\r[' + bar + '] ' + percent + '% ' + text);
  }
}

function clearProgress() {
  process.stdout.write('\r' + ' '.repeat(90) + '\r');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function downloadToFile(url, dest, label, timeout) {
  timeout = timeout || 300000;
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      headers: { 'User-Agent': 'sodas' },
      timeout: timeout,
    }, (resp) => {
      if (resp.statusCode < 200 || resp.statusCode >= 300) {
        resp.resume();
        try { fs.unlinkSync(dest); } catch (_e) { /* ignore */ }
        reject(new Error('HTTP ' + resp.statusCode + ' for ' + label));
        return;
      }
      const total = parseInt(resp.headers['content-length'] || '0', 10);
      let got = 0;
      const stream = fs.createWriteStream(dest);
      stream.on('error', (err) => {
        try { fs.unlinkSync(dest); } catch (_e) { /* ignore */ }
        reject(err);
      });
      stream.on('finish', () => {
        clearProgress();
        resolve(got);
      });
      resp.on('data', (chunk) => {
        got += chunk.length;
        stream.write(chunk);
        if (total) {
          showProgress(Math.round(got * 100 / total), label + ' ' + (got / 1048576).toFixed(1) + 'MB/' + (total / 1048576).toFixed(1) + 'MB');
        } else {
          showProgress(-1, label + ' 已下载 ' + (got / 1048576).toFixed(1) + 'MB');
        }
      });
      resp.on('end', () => {
        stream.end();
      });
      resp.on('error', (err) => {
        try { fs.unlinkSync(dest); } catch (_e) { /* ignore */ }
        reject(err);
      });
    });
    req.on('error', (err) => {
      try { fs.unlinkSync(dest); } catch (_e) { /* ignore */ }
      reject(err);
    });
    req.on('timeout', () => {
      req.destroy();
      try { fs.unlinkSync(dest); } catch (_e) { /* ignore */ }
      reject(new Error('下载超时'));
    });
    req.end();
  });
}

function findDeviceNode() {
  const roots = [];
  for (const varName of ['LOCALAPPDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'APPDATA']) {
    const val = process.env[varName];
    if (val) {
      roots.push(path.join(val, 'Soda Music'));
      roots.push(path.join(val, 'SodaMusic'));
      roots.push(path.join(val, 'Programs', 'Soda Music'));
      roots.push(path.join(val, 'Programs', 'SodaMusic'));
    }
  }
  try {
    const regKey = 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
    const { execSync } = require('child_process');
    const installLoc = execSync('reg query "HKCU\\' + regKey + '" /s /v InstallLocation 2>nul', { encoding: 'utf-8' });
    for (const line of installLoc.split('\n')) {
      const m = line.match(/InstallLocation\s+REG_SZ\s+(.+)/i);
      if (!m) continue;
      const loc = String(m[1]).trim().replace(/^"|"$/g, '');
      if (loc && /soda|汽水/i.test(loc)) {
        roots.push(loc);
      }
    }
  } catch (_e) {
    // ignore registry errors
  }

  const found = [];
  const seen = new Set();
  for (const root of roots) {
    const norm = path.normalize(root);
    if (!norm || seen.has(norm) || !fs.existsSync(norm)) continue;
    seen.add(norm);
    _walkDeviceNode(norm, found, 0);
  }
  if (!found.length) return '';
  found.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return found[0];
}

function _walkDeviceNode(root, result, depth) {
  if (depth > 8) return;
  let names;
  try {
    names = fs.readdirSync(root);
  } catch (_e) {
    return;
  }
  for (const name of names) {
    if (name === 'node_modules' || name === '$Recycle.Bin' || name === 'Windows' || name === 'AppData') continue;
    const full = path.join(root, name);
    try {
      const stat = fs.statSync(full);
      if (stat.isFile() && name.toLowerCase() === 'device.node') {
        result.push(full);
      } else if (stat.isDirectory() && !name.startsWith('.')) {
        _walkDeviceNode(full, result, depth + 1);
      }
    } catch (_e) {
      continue;
    }
  }
}

function findPluginRoot(deviceNode) {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Soda Music', 'QiShuiMusicPlugins'),
    path.join(process.env.APPDATA || '', 'Programs', 'Soda Music', 'QiShuiMusicPlugins'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  const parent = path.dirname(deviceNode || '');
  let cur = parent;
  while (cur && cur.length > 3) {
    const pluginDir = path.join(cur, 'QiShuiMusicPlugins');
    if (fs.existsSync(pluginDir)) return pluginDir;
    const next = path.dirname(cur);
    if (next === cur) break;
    cur = next;
  }
  return '';
}

function ensureNode(deviceNode) {
  const pluginRoot = findPluginRoot(deviceNode);
  const pluginNode = pluginRoot ? path.join(pluginRoot, 'tools', 'node.exe') : '';
  if (pluginNode && fs.existsSync(pluginNode)) return pluginNode;
  const which = execFileSync('where', ['node'], { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }).trim().split('\n')[0];
  if (which && fs.existsSync(which)) return which;
  const runtime = path.join(TOOLS_DIR, 'node-runtime');
  if (fs.existsSync(runtime)) {
    for (const root of _walkDir(runtime)) {
      const nodeExe = path.join(root, 'node.exe');
      if (fs.existsSync(nodeExe)) return nodeExe;
    }
  }
  const standalone = path.join(TOOLS_DIR, 'node.exe');
  if (fs.existsSync(standalone)) return standalone;
  log('没有找到 node，正在下载便携版 node（约 30MB，只需一次）...');
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  const zipPath = path.join(TOOLS_DIR, 'node.zip');
  let lastErr = '';
  for (const mirror of NODE_MIRRORS) {
    try {
      downloadToFile(mirror, zipPath, '下载 node');
      log('node 下载完成');
      break;
    } catch (e) {
      lastErr = String(e);
      continue;
    }
  }
  if (!fs.existsSync(zipPath)) throw new Error('下载 node 失败: ' + lastErr + '（请手动安装 node 后重试）');
  const runtimeDir = path.join(TOOLS_DIR, 'node-runtime');
  fs.mkdirSync(runtimeDir, { recursive: true });
  execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive -Path "' + zipPath + '" -DestinationPath "' + runtimeDir + '" -Force'], { stdio: 'inherit' });
  fs.unlinkSync(zipPath);
  for (const root of _walkDir(runtimeDir)) {
    const nodeExe = path.join(root, 'node.exe');
    if (fs.existsSync(nodeExe)) return nodeExe;
  }
  throw new Error('node 解压后找不到 node.exe');
}

function ensureFfmpeg(deviceNode) {
  const pluginRoot = findPluginRoot(deviceNode);
  const pluginFfmpeg = pluginRoot ? path.join(pluginRoot, 'bridge', 'ffmpeg.exe') : '';
  if (pluginFfmpeg && fs.existsSync(pluginFfmpeg)) return pluginFfmpeg;
  const which = execFileSync('where', ['ffmpeg'], { encoding: 'utf-8', stdio: ['pipe', 'pipe', 'pipe'] }).trim().split('\n')[0];
  if (which && fs.existsSync(which)) return which;
  const local = path.join(TOOLS_DIR, 'ffmpeg', 'ffmpeg.exe');
  if (fs.existsSync(local)) return local;
  log('没有找到 ffmpeg，正在下载便携版 ffmpeg（约 80MB，只需一次）...');
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  const zipPath = path.join(TOOLS_DIR, 'ffmpeg.zip');
  let lastErr = '';
  for (const mirror of FFMPEG_MIRRORS) {
    try {
      downloadToFile(mirror, zipPath, '下载 ffmpeg');
      log('ffmpeg 下载完成');
      break;
    } catch (e) {
      lastErr = String(e);
      continue;
    }
  }
  if (!fs.existsSync(zipPath)) throw new Error('下载 ffmpeg 失败: ' + lastErr + '（请手动安装 ffmpeg 后重试）');
  const localDir = path.join(TOOLS_DIR, 'ffmpeg');
  fs.mkdirSync(localDir, { recursive: true });
  const data = fs.readFileSync(zipPath);
  if (data.slice(0, 2).toString() === 'PK') {
    execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive -Path "' + zipPath + '" -DestinationPath "' + localDir + '" -Force'], { stdio: 'inherit' });
    let ffmpegExe = path.join(localDir, 'ffmpeg.exe');
    if (!fs.existsSync(ffmpegExe)) {
      for (const root of _walkDir(localDir)) {
        const fe = path.join(root, 'ffmpeg.exe');
        if (fs.existsSync(fe)) { ffmpegExe = fe; break; }
      }
    }
    fs.unlinkSync(zipPath);
    return ffmpegExe;
  } else {
    fs.copyFileSync(zipPath, path.join(localDir, 'ffmpeg.exe'));
    fs.unlinkSync(zipPath);
    return path.join(localDir, 'ffmpeg.exe');
  }
}

function ensureDeps() {
  let needCrypto = false;
  try { require('crypto'); } catch (_e) { needCrypto = true; }
  if (!needCrypto) return;
  log('第一次运行，正在安装 Python 小工具...');
  const python = process.env.PYTHON || 'python';
  const args = [python, '-m', 'pip', 'install', '--disable-pip-version-check', '--quiet', 'pycryptodome', 'mutagen'];
  const mirrors = [null, 'https://pypi.tuna.tsinghua.edu.cn/simple', 'https://mirrors.aliyun.com/pypi/simple/'];
  let lastErr = '';
  for (const mirror of mirrors) {
    const cmd = mirror ? [python, '-m', 'pip', 'install', '--disable-pip-version-check', '--quiet', '-i', mirror, 'pycryptodome', 'mutagen'] : args;
    try {
      execFileSync(python, cmd.slice(1), { encoding: 'utf-8', timeout: 120000 });
      log('安装完成');
      return;
    } catch (e) {
      lastErr = String(e).slice(-300);
    }
  }
  throw new Error('pip 安装失败: ' + lastErr);
}

function cacheDir() {
  return path.join(process.env.APPDATA || '', 'SodaMusic', 'LunaCacheV2');
}

function ensureLmdbModule(nodeExe, deviceNode) {
  const pluginRoot = findPluginRoot(deviceNode);
  const pluginLmdb = pluginRoot ? path.join(pluginRoot, 'bridge', 'node_modules', 'lmdb') : '';
  if (pluginLmdb && fs.existsSync(pluginLmdb)) return pluginLmdb;
  const localLmdb = path.join(TOOLS_DIR, 'node_modules', 'lmdb');
  if (fs.existsSync(localLmdb)) return localLmdb;
  log('正在用 npm 安装 lmdb 模块（只需一次）...');
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  const npmCli = path.join(path.dirname(nodeExe), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const env = Object.assign({}, process.env);
  env.PATH = path.dirname(nodeExe) + ';' + (env.PATH || '');
  let lastErr = '';
  for (const registry of NPM_REGISTRIES) {
    try {
      execFileSync(nodeExe, [npmCli, 'install', '--no-save', '--prefix', TOOLS_DIR, '--registry', registry, 'lmdb'], {
        encoding: 'utf-8', timeout: 300000, env: env, stdio: 'pipe',
      });
      if (fs.existsSync(localLmdb)) return localLmdb;
      lastErr = 'lmdb not found after install';
    } catch (e) {
      lastErr = String(e).slice(-500);
    }
  }
  throw new Error('npm 安装 lmdb 失败: ' + lastErr);
}

function* iterCacheRows(nodeExe, lmdbModule) {
  const cdir = cacheDir();
  const dbPath = path.join(cdir, 'entries.db');
  if (!fs.existsSync(dbPath)) return;
  const result = execFileSync(nodeExe, [path.join(SODAS_DIR, 'cache-reader.js'), '--cache-dir', cdir, '--lmdb-module', lmdbModule], {
    encoding: 'utf-8', timeout: 120000, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 512 * 1024 * 1024,
  });
  if (!result) return;
  for (const line of result.trim().split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    let row;
    try {
      row = JSON.parse(trimmed);
    } catch (_e) {
      continue;
    }
    const value = row.value || {};
    if (typeof value === 'object') {
      yield [row.key || '', value];
    }
  }
}

function mediaInfo(value) {
  const info = value.info || {};
  const md = info.mediaDetail || {};
  const playable = md.playable || {};
  const track = playable.track || {};
  const artists = track.artists || [];
  const artist = artists.map((a) => a.name || a.simple_display_name || '').filter(Boolean).join(' / ');
  const videoList = (md.video_model && md.video_model.video_list) || [];
  const selected = videoList.find((x) => (x.video_meta && x.video_meta.quality) === info.quality) || videoList[0] || {};
  const videoMeta = selected.video_meta || {};
  const encryptInfo = selected.encrypt_info || {};
  return {
    trackId: String(info.trackId || ''),
    title: track.name || playable.name || '',
    artist: artist,
    album: (track.album && track.album.name) || '',
    quality: info.quality || videoMeta.quality || '',
    bitrate: info.bitrate || videoMeta.bitrate || 0,
    extension: videoMeta.vtype || 'm4a',
    encrypted: Boolean(encryptInfo.encrypt),
    method: encryptInfo.encryption_method || '',
    spade: info.spade || '',
    isPreview: Boolean(info.isPreview),
    chunkId: value.chunkId || '',
    size: value.size || 0,
  };
}

function listCache(nodeExe, lmdbModule) {
  const entries = [];
  for (const [key, value] of iterCacheRows(nodeExe, lmdbModule)) {
    const info = mediaInfo(value);
    if (!info.trackId || !info.chunkId) continue;
    info.binFile = path.join(cacheDir(), info.chunkId + '.bin');
    if (!fs.existsSync(info.binFile)) continue;
    info.coverUrl = buildCoverUrl(value);
    info.lyricsLrc = buildLyrics(value);
    entries.push(info);
  }
  return entries;
}

function buildTrackList(entries) {
  const byTrack = {};
  for (const e of entries) {
    if (e.isPreview) continue;
    if (!byTrack[e.trackId]) byTrack[e.trackId] = [];
    byTrack[e.trackId].push(e);
  }
  const tracks = [];
  for (const [trackId, lst] of Object.entries(byTrack)) {
    const qualities = [...new Set(lst.filter((e) => e.quality).map((e) => e.quality))];
    qualities.sort((a, b) => {
      const ai = QUALITY_TIERS.indexOf(a);
      const bi = QUALITY_TIERS.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
    const best = qualities[0] || 'highest';
    const entry = lst.find((e) => e.quality === best) || lst[0];
    tracks.push({
      trackId,
      title: entry.title,
      artist: entry.artist,
      album: entry.album,
      bestQuality: best,
      qualities,
      chunkId: entry.chunkId,
      binFile: entry.binFile,
      size: entry.size,
      coverUrl: entry.coverUrl,
      lyricsLrc: entry.lyricsLrc,
      byQuality: {},
    });
    for (const e of lst) {
      tracks[tracks.length - 1].byQuality[e.quality || 'highest'] = {
        binFile: e.binFile,
        chunkId: e.chunkId,
        spade: e.spade,
        encrypted: e.encrypted,
        method: e.method,
        size: e.size,
      };
    }
  }
  return tracks;
}

function buildCoverUrl(value) {
  const md = (value.info || {}).mediaDetail || {};
  const playable = md.playable || {};
  const src = playable.cover_url;
  if (typeof src === 'string' && src.startsWith('http')) {
    return [src, src];
  }
  const o = (typeof src === 'object') ? src : null;
  if (!o || !o.uri) {
    const album = (playable.track || {}).album || {};
    const urlCover = album.url_cover;
    const o2 = (typeof urlCover === 'object') ? urlCover : null;
    if (!o2) return [];
    const base = (o2.urls || [''])[0];
    const uri = o2.uri || '';
    const tpl = o2.template_prefix || '';
    const crop = tpl ? '~' + tpl + '-crop-center:800:800.jpg' : '';
    return [base + uri + crop, base + uri];
  }
  const base = (o.urls || [''])[0];
  const uri = o.uri || '';
  const tpl = o.template_prefix || '';
  const crop = tpl ? '~' + tpl + '-crop-center:800:800.jpg' : '';
  return [base + uri + crop, base + uri];
}

function fmtLrc(ms) {
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const c = Math.floor((ms % 1000) / 10);
  return '[' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') + '.' + String(c).padStart(2, '0') + ']';
}

function parseKrc(content) {
  const out = [];
  for (const raw of String(content || '').split('\n')) {
    const m = raw.trim().match(/^\[(\d+),(\d+)\](.*)$/);
    if (!m) continue;
    const start = parseInt(m[1], 10);
    const dur = parseInt(m[2], 10);
    const text = m[3].replace(/<\d+,\d+,\d+>/g, '').trim();
    if (text) out.push({ start, dur, text });
  }
  return out;
}

function parseLrc(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const m = raw.trim().match(/^\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\](.*)$/);
    if (!m) continue;
    let ms = parseInt(m[1], 10) * 60000 + parseInt(m[2], 10) * 1000;
    const frac = m[3];
    if (frac) ms += Math.round(parseFloat('0.' + frac) * 1000);
    const t = (m[4] || '').trim();
    if (t) out.push({ start: ms, text: t });
  }
  return out;
}

function mergeLrc(orig, trans) {
  const out = [];
  const used = new Set();
  for (const l of orig) {
    out.push({ start: l.start, text: l.text });
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < trans.length; i++) {
      if (used.has(i)) continue;
      const d = Math.abs(trans[i].start - l.start);
      if (d < bestDist) {
        best = i;
        bestDist = d;
      }
    }
    if (best >= 0 && bestDist <= (l.dur || 0) + 1500) {
      out.push({ start: l.start, text: trans[best].text });
      used.add(best);
    }
  }
  for (let i = 0; i < trans.length; i++) {
    if (!used.has(i)) out.push(trans[i]);
  }
  out.sort((a, b) => a.start - b.start);
  return out.map((x) => fmtLrc(x.start) + x.text).join('\n');
}

function buildLyrics(value) {
  const md = (value.info || {}).mediaDetail || {};
  const l = md.lyrics;
  if (typeof l !== 'object' || l === null) return '';
  const transObj = l.translations;
  let transText = '';
  if (typeof transObj === 'object' && transObj !== null) {
    transText = transObj.cn || transObj.en || '';
  }
  const transLines = parseLrc(transText);
  const content = l.content || '';
  const krc = parseKrc(content);
  if (krc.length) return mergeLrc(krc, transLines);
  const lrc = parseLrc(content);
  if (lrc.length) return mergeLrc(lrc, transLines);
  if (transLines.length) return transLines.map((x) => fmtLrc(x.start) + x.text).join('\n');
  return '';
}

function u32(buf, off) {
  return buf.readUInt32BE(off);
}

function u16(buf, off) {
  return buf.readUInt16BE(off);
}

function readBox(buf, off, end) {
  if (off + 8 > end) return null;
  let size = u32(buf, off);
  const header = 8;
  if (size === 1) {
    if (off + 16 > end) throw new Error('invalid extended MP4 box');
    size = Number(buf.readBigUInt64BE(off + 8));
  } else if (size === 0) {
    size = end - off;
  }
  if (size < header || off + size > end) throw new Error('invalid MP4 box at ' + off);
  return {
    type: buf.slice(off + 4, off + 8).toString('latin1'),
    offset: off,
    size,
    header,
    payload: off + header,
    end: off + size,
  };
}

function childBoxes(buf, parent) {
  const result = [];
  let off = parent.payload;
  while (off + 8 <= parent.end) {
    const box = readBox(buf, off, parent.end);
    if (!box) break;
    result.push(box);
    off += box.size;
  }
  return result;
}

function descendants(buf, parent, typ) {
  const result = [];
  for (const child of childBoxes(buf, parent)) {
    if (child.type === typ) result.push(child);
    if (child.type !== 'mdat' && child.type !== 'free' && child.type !== 'skip' && child.type !== 'wide') {
      try {
        result.push(...descendants(buf, child, typ));
      } catch (_e) {
        // ignore
      }
    }
  }
  return result;
}

function findRawBox(buf, typ, start, end) {
  const needle = Buffer.from(typ, 'latin1');
  let cursor = start + 4;
  while (cursor + 4 <= end) {
    if (buf.slice(cursor, cursor + 4).equals(needle)) {
      const box = readBox(buf, cursor - 4, end);
      if (box && box.type === typ) return box;
    }
    cursor++;
  }
  return null;
}

function findTrackTables(buf) {
  const end = buf.length;
  const first = readBox(buf, 0, end);
  if (!first || first.type !== 'ftyp') throw new Error('not an MP4 file');
  const moov = readBox(buf, first.size, end);
  if (!moov || moov.type !== 'moov') throw new Error('moov box not found');
  for (const stbl of descendants(buf, moov, 'stbl')) {
    const by = {};
    for (const b of childBoxes(buf, stbl)) {
      by[b.type] = b;
    }
    const stco = by.stco || by.co64;
    const stsc = by.stsc;
    const stsz = by.stsz;
    const senc = by.senc;
    if (stco && stsc && stsz && senc) {
      const stsd = by.stsd;
      const tenc = stsd ? findRawBox(buf, 'tenc', stsd.payload, stsd.end) : null;
      return { stco, stsc, stsz, senc, tenc };
    }
  }
  throw new Error('CENC audio sample tables not found');
}

function parseSampleTables(buf, tables) {
  const { stsc, stsz, stco, senc, tenc } = tables;
  const stscCount = u32(buf, stsc.payload + 4);
  const stscEntries = [];
  for (let i = 0; i < stscCount; i++) {
    const off = stsc.payload + 8 + i * 12;
    stscEntries.push({ firstChunk: u32(buf, off), samplesPerChunk: u32(buf, off + 4) });
  }
  const fixed = u32(buf, stsz.payload + 4);
  const sampleCount = u32(buf, stsz.payload + 8);
  let sampleSizes;
  if (fixed) {
    sampleSizes = new Array(sampleCount).fill(fixed);
  } else {
    sampleSizes = [];
    for (let i = 0; i < sampleCount; i++) {
      sampleSizes.push(u32(buf, stsz.payload + 12 + i * 4));
    }
  }
  const chunkCount = u32(buf, stco.payload + 4);
  const chunkOffsets = [];
  for (let i = 0; i < chunkCount; i++) {
    if (stco.type === 'co64') {
      chunkOffsets.push(Number(buf.readBigUInt64BE(stco.payload + 8 + i * 8)));
    } else {
      chunkOffsets.push(u32(buf, stco.payload + 8 + i * 4));
    }
  }
  let ivSize = 8;
  let constantIv = null;
  if (tenc) {
    const version = buf[tenc.payload];
    const candidates = version === 0 ? [tenc.payload + 6, tenc.payload + 7] : [tenc.payload + 7, tenc.payload + 8];
    const field = candidates.find((c) => buf[c] === 8 || buf[c] === 16) || candidates[0];
    ivSize = buf[field];
    if (!ivSize) {
      const constantSize = buf[field + 16];
      constantIv = buf.slice(field + 17, field + 17 + constantSize);
      ivSize = constantIv.length;
    }
  }
  if (ivSize !== 8 && ivSize !== 16) throw new Error('unsupported CENC IV size: ' + ivSize);
  const sencFlags = u32(buf, senc.payload) & 0x00ffffff;
  const sencCount = u32(buf, senc.payload + 4);
  if (sencCount !== sampleCount) throw new Error('senc/stsz count mismatch: ' + sencCount + '/' + sampleCount);
  const samples = [];
  let cursor = senc.payload + 8;
  for (let i = 0; i < sencCount; i++) {
    let iv;
    if (constantIv !== null) {
      iv = constantIv;
    } else {
      iv = buf.slice(cursor, cursor + ivSize);
      cursor += ivSize;
    }
    const subsamples = [];
    if (sencFlags & 2) {
      const subCount = u16(buf, cursor);
      cursor += 2;
      for (let j = 0; j < subCount; j++) {
        subsamples.push({ clear: u16(buf, cursor), encrypted: u32(buf, cursor + 2) });
        cursor += 6;
      }
    }
    samples.push({ iv, subsamples });
  }
  const offsets = [];
  let sampleIndex = 0;
  for (let chunk = 1; chunk <= chunkCount; chunk++) {
    let entry = stscEntries[0];
    for (const cand of stscEntries) {
      if (cand.firstChunk <= chunk) entry = cand;
      else break;
    }
    let offset = chunkOffsets[chunk - 1];
    for (let j = 0; j < entry.samplesPerChunk; j++) {
      if (sampleIndex >= sampleCount) break;
      offsets.push({
        offset,
        size: sampleSizes[sampleIndex],
        iv: samples[sampleIndex].iv,
        subsamples: samples[sampleIndex].subsamples,
      });
      offset += sampleSizes[sampleIndex];
      sampleIndex++;
    }
  }
  if (sampleIndex !== sampleCount) throw new Error('sample table ended early: ' + sampleIndex + '/' + sampleCount);
  return offsets;
}

function decryptSample(data, key, sample) {
  const iv = sample.iv;
  const init = iv.length === 16 ? iv : Buffer.concat([iv, Buffer.alloc(16 - iv.length)]);
  const cipher = crypto.createDecipheriv('aes-128-ctr', key, init);
  cipher.setAutoPadding(false);
  if (!sample.subsamples || sample.subsamples.length === 0) {
    return Buffer.concat([cipher.update(data), cipher.final()]);
  }
  const out = Buffer.alloc(data.length);
  let src = 0;
  let dst = 0;
  for (const part of sample.subsamples) {
    const cl = part.clear;
    if (cl) {
      data.copy(out, dst, src, src + cl);
      src += cl;
      dst += cl;
    }
    const en = part.encrypted;
    if (en) {
      const decrypted = cipher.update(data.slice(src, src + en));
      decrypted.copy(out, dst);
      src += en;
      dst += en;
    }
  }
  if (src < data.length) {
    data.copy(out, dst, src);
  }
  return out;
}

function decryptM4a(source, destination, key) {
  const data = fs.readFileSync(source);
  const tables = findTrackTables(data);
  const samples = parseSampleTables(data, tables);
  const out = Buffer.from(data);
  for (const s of samples) {
    if (s.offset < 0 || s.offset + s.size > data.length) throw new Error('sample outside file');
    const encrypted = out.slice(s.offset, s.offset + s.size);
    const plain = decryptSample(encrypted, key, s);
    if (plain.length !== s.size) throw new Error('decrypted sample size changed');
    plain.copy(out, s.offset);
  }
  fs.writeFileSync(destination, out);
  return samples.length;
}

function mp4DurationSeconds(filePath) {
  try {
    const data = fs.readFileSync(filePath);
    const end = data.length;
    const first = readBox(data, 0, end);
    if (!first || first.type !== 'ftyp') return 0;
    const moov = readBox(data, first.size, end);
    if (!moov || moov.type !== 'moov') return 0;
    const boxes = descendants(data, moov, 'mdhd').concat(descendants(data, moov, 'mvhd'));
    for (const box of boxes) {
      const version = data[box.payload];
      const timescale = u32(data, box.payload + 12);
      let duration;
      if (version === 0) {
        duration = u32(data, box.payload + 16);
      } else {
        duration = Number(data.readBigUInt64BE(box.payload + 16));
      }
      if (timescale) return duration / timescale;
    }
  } catch (_e) {
    // ignore
  }
  return 0;
}

async function downloadCover(urls, nameBase) {
  if (!urls || !urls.length) return '';
  fs.mkdirSync(COVER_DIR, { recursive: true });
  for (const url of urls) {
    if (!url) continue;
    const dest = path.join(COVER_DIR, sanitize(nameBase) + '.jpg');
    try {
      await downloadToFile(url, dest, '下载封面', 30000);
      if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return dest;
    } catch (_e) {
      continue;
    } finally {
      if (fs.existsSync(dest) && (!fs.statSync(dest).size || fs.statSync(dest).size <= 1000)) {
        try { fs.unlinkSync(dest); } catch (_e) { /* ignore */ }
      }
    }
  }
  return '';
}

function saveLyrics(track, nameBase) {
  const lrc = (track.lyricsLrc || '').trim();
  if (!lrc) return '';
  fs.mkdirSync(LYRIC_DIR, { recursive: true });
  const dest = path.join(LYRIC_DIR, sanitize(nameBase) + '.lrc');
  const header = '[ti:' + (track.title || '') + ']\n[ar:' + (track.artist || '') + ']\n[al:' + (track.album || '') + ']\n\n';
  fs.writeFileSync(dest, header + lrc + '\n', { encoding: 'utf-8' });
  return dest;
}

function remuxWithFfmpeg(ffmpegExe, source, dest, title, artist, album, duration) {
  duration = duration || 0;
  const args = [
    '-y', '-v', 'error', '-nostats', '-progress', 'pipe:1',
    '-i', source, '-map', '0:a:0',
    '-metadata', 'title=' + (title || '未知歌曲'),
    '-metadata', 'artist=' + (artist || '未知艺人'),
    '-metadata', 'album=' + (album || ''),
    '-c', 'copy', '-movflags', '+faststart', dest,
  ];
  const short = (title || '').substring(0, 16);
  const proc = spawn(ffmpegExe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let lastPct = -1;
  proc.stdout.on('data', (data) => {
    const lines = data.toString().split('\n');
    for (const line of lines) {
      if (line.startsWith('out_time_us=')) {
        try {
          const us = parseInt(line.split('=')[1], 10);
          if (duration > 0) {
            const pct = Math.min(Math.round(us / duration / 1e6 * 100), 100);
            if (pct !== lastPct) {
              lastPct = pct;
              showProgress(pct, '重封装 ' + short);
            }
          }
        } catch (_e) {
          // ignore
        }
      }
    }
  });
  return new Promise((resolve, reject) => {
    proc.on('close', (code) => {
      clearProgress();
      if (code !== 0) {
        reject(new Error('ffmpeg 重封装失败 (exit code ' + code + ')'));
      } else {
        resolve();
      }
    });
    proc.stderr.on('data', (_data) => {
      // ignore stderr
    });
    proc.on('error', reject);
  });
}

function detectImageType(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    fs.readSync(fd, buf, 0, 16, 0);
    fs.closeSync(fd);
    if (buf.slice(0, 3).toString('hex') === 'ffd8ff') return { ext: 'jpg', mime: 'image/jpeg' };
    if (buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a') return { ext: 'png', mime: 'image/png' };
    if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  } catch (_e) { /* ignore */ }
  return { ext: 'jpg', mime: 'image/jpeg' };
}

function writeTags(ffmpegExe, filePath, title, artist, album, coverPath) {
  const args = ['-y', '-v', 'error', '-i', filePath];
  if (coverPath && fs.existsSync(coverPath)) {
    const it = detectImageType(coverPath);
    args.push('-i', coverPath, '-map', '0:a:0', '-map', '1:v:0', '-disposition:v', 'attached_pic',
      '-metadata:s:v', 'title=Album cover', '-metadata:s:v', 'comment=Cover (front)',
      '-metadata:s:v', 'filename=cover.' + it.ext, '-metadata:s:v', 'mimetype=' + it.mime);
  }
  args.push('-metadata', 'title=' + (title || '未知歌曲'),
    '-metadata', 'artist=' + (artist || '未知艺人'),
    '-metadata', 'album=' + (album || ''),
    '-c', 'copy');
  const tmp = filePath + '.tmp.m4a';
  try {
    execFileSync(ffmpegExe, args.concat([tmp]), { encoding: 'utf-8', timeout: 180000 });
  } catch (e) {
    log('  writeTags 失败: ' + String(e.message).substring(0, 150));
    if (e.stderr) log('  ffmpeg stderr: ' + String(e.stderr).substring(0, 600));
    throw e;
  }
  if (fs.existsSync(tmp)) {
    fs.renameSync(tmp, filePath);
  }
}

function getKey(nodeExe, deviceNode, spade) {
  const result = execFileSync(nodeExe, [path.join(SODAS_DIR, 'spade.js'), deviceNode, spade], {
    encoding: 'utf-8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const key = result.trim();
  if (!/^[0-9a-f]{32}$/i.test(key)) {
    throw new Error('密钥计算失败: ' + (result.stderr || '未知错误'));
  }
  return key;
}

async function downloadTrack(track, state, nodeExe, deviceNode, ffmpegExe, quality) {
  const label = QUALITY_LABELS[quality] || quality;
  log('下载开始 [' + label + '] ' + track.title + ' - ' + track.artist);
  const entry = track.byQuality[quality] || track.byQuality[track.bestQuality];
  const binFile = entry.binFile;
  const nameBase = track.title || track.trackId;
  const baseName = sanitize(nameBase + ' - ' + (track.artist || '未知艺人')).substring(0, 150).replace(/\s+$/, '');
  let dest = path.join(MUSIC_DIR, baseName + '.m4a');
  fs.mkdirSync(MUSIC_DIR, { recursive: true });
  if (fs.existsSync(dest)) {
    const ext = path.extname(dest);
    const base = dest.substring(0, dest.length - ext.length);
    dest = base + '_' + track.trackId + ext;
  }
  const tmp = dest + '.tmp';
  if (entry.encrypted) {
    const spade = entry.spade || '';
    if (!spade) throw new Error('无法获取解密密钥（缓存里没有 spade）');
    const key = getKey(nodeExe, deviceNode, spade);
    decryptM4a(binFile, tmp, Buffer.from(key, 'hex'));
  } else {
    fs.copyFileSync(binFile, tmp);
  }
  const coverPath = await downloadCover(track.coverUrl || [], nameBase);
  const duration = mp4DurationSeconds(tmp);
  await remuxWithFfmpeg(ffmpegExe, tmp, dest, track.title, track.artist, track.album, duration);
  await writeTags(ffmpegExe, dest, track.title, track.artist, track.album, coverPath);
  try { fs.unlinkSync(tmp); } catch (_e) { /* ignore */ }
  const lyricPath = saveLyrics(track, nameBase);
  state.downloaded = state.downloaded || {};
  state.downloaded[track.trackId] = {
    quality, title: track.title, artist: track.artist,
    output: dest, at: Math.floor(Date.now() / 1000), media: 1,
  };
  saveState(state);
  const extra = [];
  if (coverPath) extra.push('封面:' + path.basename(coverPath));
  if (lyricPath) extra.push('歌词:' + path.basename(lyricPath));
  const size = fs.existsSync(dest) ? fs.statSync(dest).size : 0;
  if (extra.length) {
    log('下载完成 ' + dest + ' (' + size + ' bytes)，' + extra.join('，'));
  } else {
    log('下载完成 ' + dest + ' (' + size + ' bytes)');
  }
  return true;
}

function pickDownloadable(tracks, state) {
  const result = [];
  let waiting = 0;
  const downloaded = state.downloaded || {};
  for (const track of tracks) {
    const old = downloaded[track.trackId];
    if (old && old.quality === track.bestQuality && old.media) continue;
    let age;
    try {
      age = (Date.now() - fs.statSync(track.binFile).mtimeMs);
    } catch (_e) {
      age = Infinity;
    }
    if (age <= 60000 && track.size) {
      waiting++;
      continue;
    }
    result.push(track);
  }
  return [result, waiting];
}

async function scanAndDownload(state, nodeExe, lmdbModule, deviceNode, ffmpegExe, limit, randomPick, qualityLimit) {
  let entries;
  try {
    entries = listCache(nodeExe, lmdbModule);
  } catch (e) {
    log('扫描缓存失败: ' + e.message);
    return 0;
  }
  const tracks = buildTrackList(entries);
  const [pending, waiting] = pickDownloadable(tracks, state);
  if (waiting) {
    log('有 ' + waiting + ' 首刚播放的歌缓存还没稳定（缓存满 60 秒才会下载），下一轮扫描会自动下载');
  }
  let allowed;
  if (qualityLimit && QUALITY_TIERS.includes(qualityLimit)) {
    allowed = new Set(QUALITY_TIERS.slice(QUALITY_TIERS.indexOf(qualityLimit)));
    for (let i = pending.length - 1; i >= 0; i--) {
      if (!allowed.intersection(pending[i].qualities)) pending.splice(i, 1);
    }
  }
  if (randomPick) {
    for (let i = pending.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pending[i], pending[j]] = [pending[j], pending[i]];
    }
    if (limit !== null && limit !== undefined) pending = pending.slice(0, limit);
  }
  let count = 0;
  for (const track of pending) {
    if (limit !== null && limit !== undefined && !randomPick && count >= limit) break;
    let ok = false;
    for (const q of track.qualities) {
      if (allowed && !allowed.has(q)) continue;
      try {
        await downloadTrack(track, state, nodeExe, deviceNode, ffmpegExe, q);
        ok = true;
        break;
      } catch (e) {
        const msg = e.message;
        if (msg.includes('No matching resourceId') || msg.includes('sample tables not found') || msg.includes('密钥')) {
          log('  ' + track.title + ' 的 ' + (QUALITY_LABELS[q] || q) + ' 失败: ' + msg.substring(0, 120) + '，试下一档');
          continue;
        }
        log('下载失败 ' + track.title + ': ' + msg.substring(0, 200));
        if (e.stderr) log('  stderr: ' + String(e.stderr).substring(0, 400));
        break;
      }
    }
    if (ok) count++;
    await sleep(1500);
  }
  log('本轮扫描完成：缓存歌曲 ' + tracks.length + ' 首，新下载 ' + count + ' 首');
  return count;
}

function _walkDir(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(..._walkDir(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const once = args.includes('--once');
  const watch = args.includes('--watch');
  let qualityArg = null;
  let countArg = null;
  for (const arg of args) {
    if (arg.startsWith('--quality=')) {
      qualityArg = arg.split('=', 2)[1];
    } else if (/^\d+$/.test(arg)) {
      countArg = parseInt(arg, 10);
    }
  }
  for (const d of [MUSIC_DIR, COVER_DIR, LYRIC_DIR]) {
    fs.mkdirSync(d, { recursive: true });
  }
  log('========================================');
  log('汽水音乐自动下载器（独立版）启动');
  log('保存位置: ' + MUSIC_DIR + '（封面 ' + COVER_DIR + '，歌词 ' + LYRIC_DIR + '）');
  const cd = cacheDir();
  if (!fs.existsSync(path.join(cd, 'entries.db'))) {
    log('没有找到汽水音乐缓存。请先安装汽水音乐并播放几首歌，再运行本脚本。');
    return;
  }
  ensureDeps();
  const deviceNode = findDeviceNode();
  if (!deviceNode) {
    log('没有找到汽水音乐自带的 device.node（无法解密）。');
    log('请确认汽水音乐已正确安装（在它自己的安装目录里）。');
    return;
  }
  log('已找到: ' + deviceNode);
  const nodeExe = ensureNode(deviceNode);
  log('node: ' + nodeExe);
  const ffmpegExe = ensureFfmpeg(deviceNode);
  log('ffmpeg: ' + ffmpegExe);
  const lmdbModule = ensureLmdbModule(nodeExe, deviceNode);
  log('lmdb 模块: ' + lmdbModule);
  if (qualityArg) {
    log('指定音质上限: ' + (QUALITY_LABELS[qualityArg] || qualityArg));
  }
  if (countArg !== null) {
    log('本次随机下载 ' + countArg + ' 首');
  }
  const state = loadState();
  if (once) {
    await scanAndDownload(state, nodeExe, lmdbModule, deviceNode, ffmpegExe, null, false, qualityArg);
    log('单次运行结束');
    return;
  }
  if (countArg !== null) {
    await scanAndDownload(state, nodeExe, lmdbModule, deviceNode, ffmpegExe, countArg, true, qualityArg);
    log('已按需求随机下载 ' + countArg + ' 首，运行结束');
    return;
  }
  if (!watch) {
    log('进入监视模式：每 15 秒扫描一次，发现新缓存的歌就自动下载');
    log('注意：刚播放的歌要等约 60 秒（等缓存写完整）才会下载，避免下到半截文件');
    log('按 Ctrl + C 停止');
  }
  while (true) {
    await scanAndDownload(state, nodeExe, lmdbModule, deviceNode, ffmpegExe, null, false, qualityArg);
    await sleep(15000);
  }
}

if (require.main === module) {
  main().catch((e) => {
    log('出错: ' + e.message);
    process.exit(1);
  });
}

module.exports = { main };