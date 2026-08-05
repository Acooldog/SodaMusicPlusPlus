#!/usr/bin/env node
'use strict';

// 监听 music 文件夹，有新文件自动上传到服务器
// 配置文件：config_sync.json（第一次运行会自动生成，填好服务器信息再运行）
// 用法：tools\node.exe sync_music.js

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const SYNC_DIR = path.dirname(path.resolve(__filename));
const CONFIG_FILE = path.join(SYNC_DIR, 'config_sync.json');
const LOCAL_DIR = path.join(SYNC_DIR, 'music');
const TOOLS_DIR = path.join(SYNC_DIR, 'tools');

const NPM_REGISTRIES = ['https://registry.npmjs.org', 'https://registry.npmmirror.com'];

function log(msg) {
  const line = new Date().toISOString().replace('T', ' ').substring(0, 19) + ' ' + msg;
  console.log(line);
}

function installSsh2() {
  log('首次运行，正在安装 ssh2-sftp-client（只需一次）...');
  const nodeExe = process.execPath;
  const npmCli = path.join(path.dirname(nodeExe), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const env = Object.assign({}, process.env);
  env.PATH = path.dirname(nodeExe) + ';' + (env.PATH || '');
  fs.mkdirSync(TOOLS_DIR, { recursive: true });
  let lastErr = '';
  for (const registry of NPM_REGISTRIES) {
    try {
      execFileSync(nodeExe, [npmCli, 'install', '--no-save', '--prefix', TOOLS_DIR, '--registry', registry, 'ssh2-sftp-client'], {
        encoding: 'utf-8', timeout: 300000, env: env, stdio: 'pipe',
      });
      try {
        require('ssh2-sftp-client');
        log('安装完成');
        return true;
      } catch (_e) {
        lastErr = 'ssh2-sftp-client not found after install';
      }
    } catch (e) {
      lastErr = String(e).slice(-500);
    }
  }
  log('ssh2-sftp-client 安装失败: ' + lastErr);
  return false;
}

const SSH2_MODULE = path.join(TOOLS_DIR, 'node_modules', 'ssh2-sftp-client');

function loadSftpClient() {
  try {
    return require(SSH2_MODULE);
  } catch (_e) {
    try {
      return require('ssh2-sftp-client');
    } catch (_e2) {
      return null;
    }
  }
}

let SftpClient = loadSftpClient();
if (!SftpClient) {
  if (!installSsh2()) {
    process.exit(1);
  }
  SftpClient = loadSftpClient();
}

function getDefaultConfig() {
  return {
    host: '服务器IP',
    port: 22,
    user: 'root',
    password: '密码',
    remote_dir: '/www/dk_project/dk_app/navidrome/navidrome_amYe/music',
    scan_interval: 5,
    min_age_seconds: 60,
  };
}

function loadOrCreateConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    console.log('配置文件不存在，已自动生成: ' + CONFIG_FILE);
    console.log('请编辑 config_sync.json，填上你的服务器信息，然后重新运行。');
    const cfg = getDefaultConfig();
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), { encoding: 'utf-8' });
    process.exit(0);
  }
  const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, { encoding: 'utf-8' }));
  for (const key of ['host', 'port', 'user', 'password']) {
    const v = cfg[key];
    if (!v || v === '服务器IP' || v === '你的密码') {
      console.log('config_sync.json 里还有占位信息没填（服务器IP / 密码），填好再运行。');
      process.exit(1);
    }
  }
  return cfg;
}

async function ensureRemoteDir(sftp, remoteDir) {
  const parts = String(remoteDir).replace(/\/+/g, '/').replace(/^\//, '').replace(/\/$/, '').split('/');
  let cur = '';
  for (const part of parts) {
    if (!part) continue;
    cur += '/' + part;
    try {
      await sftp.stat(cur);
    } catch (_e) {
      try {
        await sftp.mkdir(cur, true);
        console.log('创建文件夹: ' + cur);
      } catch (_e2) {
        // ignore
      }
    }
  }
}

function skipFile(name, fullPath, minAge) {
  if (path.extname(name).toLowerCase() === '.tmp') return true;
  try {
    if (Date.now() / 1000 - fs.statSync(fullPath).mtimeMs / 1000 < minAge) return true;
  } catch (_e) {
    return true;
  }
  return false;
}

function walkSync(dir, cb) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_e) {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSync(full, cb);
    else if (entry.isFile()) cb(full, entry.name);
  }
}

async function syncOnce(sftp, remoteBase, localDir, minAge, done) {
  await ensureRemoteDir(sftp, remoteBase);
  let uploaded = 0;
  await new Promise((resolve) => {
    walkSync(localDir, async (fullPath, name) => {
      await (async () => {
        const rel = path.relative(localDir, fullPath);
        const remoteDir = remoteBase.replace(/\/+$/, '') + '/' + rel.split('\\').slice(0, -1).join('/');
        await ensureRemoteDir(sftp, remoteDir);
        if (skipFile(name, fullPath, minAge)) return;
        const remotePath = remoteDir + '/' + name;
        if (done.has(remotePath)) return;
        let serverFiles = [];
        try {
          serverFiles = await sftp.list(remoteDir);
        } catch (_e) {
          // ignore
        }
        if (serverFiles.some((f) => f.name === name)) {
          done.add(remotePath);
          return;
        }
        console.log('正在上传: ' + rel.replace(/\\/g, '/'));
        await sftp.fastPut(fullPath, remotePath);
        done.add(remotePath);
        uploaded += 1;
      })();
    });
    resolve();
  });
  return uploaded;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const cfg = loadOrCreateConfig();
  const host = cfg.host;
  const port = cfg.port || 22;
  const user = cfg.user;
  const password = cfg.password;
  const remoteDir = cfg.remote_dir || '/www/dk_project/dk_app/navidrome/navidrome_amYe/music';
  const interval = cfg.scan_interval || 5;
  const minAge = cfg.min_age_seconds || 60;

  console.log('开始监听 ' + LOCAL_DIR + '（Ctrl+C 退出）');
  console.log('- 跳过 .tmp 文件');
  console.log('- 跳过 ' + minAge + ' 秒内修改过的文件（等下载完成）');

  const sftp = new SftpClient();
  const done = new Set();
  let connected = false;
  try {
    while (true) {
      try {
        if (!connected) {
          console.log('重新连接服务器...');
          await sftp.connect({ host: host, port: port, username: user, password: password });
          connected = true;
        }
        const n = await syncOnce(sftp, remoteDir, LOCAL_DIR, minAge, done);
        if (n) console.log('本轮上传 ' + n + ' 个新文件');
      } catch (e) {
        console.log('出错: ' + e.message + '，' + interval + '秒后重试');
        try {
          await sftp.end();
        } catch (_e2) {
          // ignore
        }
        connected = false;
        await sleep(interval * 1000);
      }
      await sleep(interval * 1000);
    }
  } catch (_e) {
    // Ctrl+C 等退出
  } finally {
    try {
      await sftp.end();
    } catch (_e) {
      // ignore
    }
    console.log('\n已退出');
  }
}

main();
